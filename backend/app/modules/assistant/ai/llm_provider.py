"""Adapter OpenAI-compatible LLM (NVIDIA NIM, lokalna Ollama, OpenRouter)."""

import asyncio
import json
import logging
import math
import re
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from app.modules.assistant.ai.base import (
    LLMBusyError,
    LLMModelGoneError,
    LLMResponseError,
    LLMTimeoutError,
    LLMUpstreamError,
)
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.schemas import LLMResult, LLMUsage

logger = logging.getLogger(__name__)

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_THINK_OPEN_RE = re.compile(r"<think>", re.IGNORECASE)
_THINK_CLOSE_RE = re.compile(r"</think>", re.IGNORECASE)
_THINKING_ERROR_HINTS = (
    "chat_template_kwargs",
    "enable_thinking",
    "extra",
    "unknown",
    "unexpected",
)


def _is_thinking_kwargs_error(status: int, body_text: str) -> bool:
    if status not in (400, 422):
        return False
    lowered = body_text.lower()
    return any(hint in lowered for hint in _THINKING_ERROR_HINTS)


def strip_thinking(text: str) -> str:
    """Usuwa rozumowanie modelu z odpowiedzi.

    Obsługuje pełne bloki <think>...</think>, osierocony </think> (szablon dodał otwarcie
    w prompcie, więc model zwraca tylko zamknięcie) oraz niezamknięty <think> (odpowiedź
    urwana przez max_tokens w trakcie rozumowania).
    """
    cleaned = _THINK_BLOCK_RE.sub("", text)
    closes = list(_THINK_CLOSE_RE.finditer(cleaned))
    if closes:
        cleaned = cleaned[closes[-1].end() :]
    open_match = _THINK_OPEN_RE.search(cleaned)
    if open_match:
        cleaned = cleaned[: open_match.start()]
    return cleaned.strip()


def parse_retry_after(value: str | None) -> int | None:
    """Zamienia nagłówek Retry-After (sekundy albo data HTTP) na liczbę sekund."""
    if not value:
        return None
    value = value.strip()
    try:
        seconds = float(value)
    except ValueError:
        try:
            moment = parsedate_to_datetime(value)
        except (TypeError, ValueError):
            return None
        if moment.tzinfo is None:
            moment = moment.replace(tzinfo=UTC)
        seconds = (moment - datetime.now(UTC)).total_seconds()
    if not math.isfinite(seconds):
        return None
    return max(0, math.ceil(seconds))


def _extract_message_details(
    response_data: dict[str, Any], *, fallback_model: str
) -> tuple[str, str | None, int]:
    """Wyciąga treść, finish_reason i długość reasoning_content/reasoning z odpowiedzi OpenAI."""
    try:
        choice = response_data["choices"][0]
        message = choice["message"]
        content = message.get("content")
    except (KeyError, IndexError, TypeError, AttributeError) as exc:
        keys = list(response_data.keys()) if isinstance(response_data, dict) else type(response_data).__name__
        logger.warning(
            "Nieoczekiwana struktura odpowiedzi LLM (model=%s, keys=%s): %s",
            fallback_model,
            keys,
            exc,
        )
        raise LLMResponseError("Nieoczekiwana struktura odpowiedzi z API LLM.") from exc

    finish_reason = choice.get("finish_reason") if isinstance(choice, dict) else None
    reasoning_raw = message.get("reasoning_content")
    if reasoning_raw is None:
        reasoning_raw = message.get("reasoning")
    reasoning_len = len(reasoning_raw) if isinstance(reasoning_raw, str) else 0

    if isinstance(content, list):
        content = "\n".join(
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        )
    if content is None:
        content = ""
    if not isinstance(content, str):
        logger.warning(
            "Treść odpowiedzi modelu LLM nie jest tekstem (model=%s, typ=%s)",
            fallback_model,
            type(content).__name__,
        )
        raise LLMResponseError("Treść odpowiedzi modelu LLM nie jest tekstem.")
    return content, finish_reason, reasoning_len


def _extract_usage(response_data: dict[str, Any]) -> LLMUsage:
    usage = response_data.get("usage")
    if not isinstance(usage, dict):
        return LLMUsage()
    fields = ("prompt_tokens", "completion_tokens", "total_tokens")
    return LLMUsage(
        **{
            k: v
            for k in fields
            if isinstance((v := usage.get(k)), int) and not isinstance(v, bool)
        }
    )


class OpenAICompatibleLLMProvider:
    """Klient LLM wykorzystujący wspólny endpoint /v1/chat/completions.

    Instancja powinna być jedna na proces (singleton w `lifespan` FastAPI), bo semafor
    ogranicza liczbę równoległych wywołań dla całego backendu. Błędów nie ponawia:
    przy 429 lepiej szybko oddać "zajęte" niż zużywać limit klucza.
    """

    def __init__(
        self,
        settings: AssistantSettings,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._http_client = http_client
        self._owns_http_client = http_client is None
        self._closed = False
        self._supports_thinking_kwargs = settings.llm_enable_thinking is not None
        self._semaphore = asyncio.Semaphore(settings.llm_max_concurrency)

    def _get_http_client(self) -> httpx.AsyncClient:
        if self._closed:
            raise RuntimeError("Provider LLM został już zamknięty.")
        if self._http_client is None:
            self._http_client = httpx.AsyncClient(timeout=self._settings.llm_timeout_seconds)
        return self._http_client

    async def aclose(self) -> None:
        """Zamyka klienta HTTP, jeśli provider sam go utworzył."""
        self._closed = True
        if self._owns_http_client and self._http_client is not None:
            await self._http_client.aclose()
            self._http_client = None

    def _build_payload(self, messages: list[dict[str, Any]]) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "model": self._settings.llm_model,
            "messages": messages,
            "temperature": self._settings.llm_temperature,
            "max_tokens": self._settings.llm_max_tokens,
            "stream": False,
        }
        if self._supports_thinking_kwargs and self._settings.llm_enable_thinking is not None:
            payload["chat_template_kwargs"] = {
                "enable_thinking": self._settings.llm_enable_thinking
            }
        return payload

    def _raise_for_status(self, response: httpx.Response) -> None:
        status = response.status_code
        if status < 400:
            return
        snippet = response.text[:300].strip()
        if status == 429:
            retry_after = parse_retry_after(response.headers.get("Retry-After"))
            logger.warning(
                "Limit zapytań LLM (HTTP 429, model=%s, retry_after=%s): %s",
                self._settings.llm_model,
                retry_after,
                snippet,
            )
            raise LLMBusyError(
                "Limit zapytań do modelu AI został wyczerpany. Spróbuj ponownie za chwilę.",
                retry_after=retry_after,
            )
        if status == 410:
            logger.error(
                "Model LLM %r został wycofany przez dostawcę (410 Gone). Zmień LLM_MODEL. %s",
                self._settings.llm_model,
                snippet,
            )
            raise LLMModelGoneError(
                f"Model {self._settings.llm_model} nie jest już dostępny u dostawcy (410).",
                status_code=status,
            )
        logger.warning(
            "Serwer LLM zwrócił HTTP %s (model=%s): %s",
            status,
            self._settings.llm_model,
            snippet,
        )
        raise LLMUpstreamError(
            f"Serwer LLM zwrócił błąd HTTP {status}: {snippet}", status_code=status
        )

    async def _send_post(
        self, url: str, headers: dict[str, str], messages: list[dict[str, Any]]
    ) -> httpx.Response:
        try:
            return await self._get_http_client().post(
                url,
                headers=headers,
                json=self._build_payload(messages),
                timeout=self._settings.llm_timeout_seconds,
            )
        except httpx.TimeoutException as exc:
            logger.warning(
                "Przekroczono czas oczekiwania (%s s) na LLM (model=%s): %s",
                self._settings.llm_timeout_seconds,
                self._settings.llm_model,
                exc,
            )
            raise LLMTimeoutError(
                f"Przekroczono czas oczekiwania ({self._settings.llm_timeout_seconds} s) na LLM."
            ) from exc
        except httpx.HTTPError as exc:
            logger.warning(
                "Błąd połączenia HTTP z serwerem LLM (model=%s): %s",
                self._settings.llm_model,
                exc,
            )
            raise LLMUpstreamError(f"Błąd połączenia z serwerem LLM: {exc}") from exc

    async def _post_completion(self, messages: list[dict[str, Any]]) -> dict[str, Any]:
        url = f"{self._settings.llm_base_url.rstrip('/')}/chat/completions"
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        api_key = self._settings.llm_api_key.strip()
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        response = await self._send_post(url, headers, messages)
        if self._supports_thinking_kwargs and _is_thinking_kwargs_error(
            response.status_code, response.text
        ):
            logger.warning(
                "Serwer LLM odrzucił chat_template_kwargs (HTTP %s, model=%s); "
                "wyłączam parametr dla kolejnych zapytań i ponawiam.",
                response.status_code,
                self._settings.llm_model,
            )
            self._supports_thinking_kwargs = False
            response = await self._send_post(url, headers, messages)

        self._raise_for_status(response)

        try:
            data = response.json()
        except json.JSONDecodeError as exc:
            logger.warning(
                "Nieprawidłowy JSON w odpowiedzi LLM (model=%s, status=%s): %s",
                self._settings.llm_model,
                response.status_code,
                response.text[:300].strip(),
            )
            raise LLMResponseError("Odpowiedź HTTP z serwera LLM nie jest poprawnym JSON.") from exc
        if not isinstance(data, dict):
            logger.warning(
                "Odpowiedź LLM nie jest obiektem JSON (model=%s, typ=%s)",
                self._settings.llm_model,
                type(data).__name__,
            )
            raise LLMResponseError("Odpowiedź HTTP z serwera LLM musi być obiektem JSON.")
        return data

    async def _acquire_slot(self) -> None:
        try:
            async with asyncio.timeout(self._settings.llm_queue_timeout_seconds):
                await self._semaphore.acquire()
        except TimeoutError as exc:
            logger.warning(
                "Kolejka LLM pełna: przekroczono limit oczekiwania %s s (model=%s)",
                self._settings.llm_queue_timeout_seconds,
                self._settings.llm_model,
            )
            raise LLMBusyError(
                "Asystent AI jest zajęty innymi pytaniami. Spróbuj ponownie za chwilę."
            ) from exc

    async def complete(self, messages: list[dict[str, Any]]) -> LLMResult:
        """Wysyła rozmowę do LLM i zwraca odpowiedź oczyszczoną z bloków <think>."""
        await self._acquire_slot()
        try:
            data = await self._post_completion(messages)
        finally:
            self._semaphore.release()

        content, finish_reason, reasoning_len = _extract_message_details(
            data, fallback_model=self._settings.llm_model
        )
        usage = _extract_usage(data)
        raw_model = data.get("model")
        model = raw_model if isinstance(raw_model, str) and raw_model else self._settings.llm_model
        answer = strip_thinking(content)
        if not answer:
            logger.warning(
                "Model LLM zwrócił pustą odpowiedź: model=%s finish_reason=%s "
                "reasoning_len=%d usage=%s",
                model,
                finish_reason,
                reasoning_len,
                usage.model_dump(),
            )
            if finish_reason == "length":
                hint = " (limit max_tokens zużyty na rozumowanie?)"
            elif reasoning_len > 0:
                hint = " (model zwrócił wyłącznie rozumowanie bez odpowiedzi końcowej)"
            else:
                hint = ""
            raise LLMResponseError(f"Model LLM zwrócił pustą odpowiedź{hint}.")

        return LLMResult(
            answer=answer,
            model=model,
            finish_reason=finish_reason if isinstance(finish_reason, str) else None,
            usage=usage,
        )

