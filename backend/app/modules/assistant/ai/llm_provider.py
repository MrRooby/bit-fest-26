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


def _extract_message_text(response_data: dict[str, Any]) -> tuple[str, str | None]:
    """Wyciąga treść i finish_reason pierwszej odpowiedzi ze struktury OpenAI.

    Pole `reasoning_content` (rozumowanie modeli NIM) jest celowo pomijane.
    """
    try:
        choice = response_data["choices"][0]
        content = choice["message"].get("content")
    except (KeyError, IndexError, TypeError, AttributeError) as exc:
        raise LLMResponseError("Nieoczekiwana struktura odpowiedzi z API LLM.") from exc

    finish_reason = choice.get("finish_reason") if isinstance(choice, dict) else None
    if isinstance(content, list):
        content = "\n".join(
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        )
    if content is None:
        content = ""
    if not isinstance(content, str):
        raise LLMResponseError("Treść odpowiedzi modelu LLM nie jest tekstem.")
    return content, finish_reason


def _extract_usage(response_data: dict[str, Any]) -> LLMUsage:
    usage = response_data.get("usage")
    if not isinstance(usage, dict):
        return LLMUsage()
    fields = ("prompt_tokens", "completion_tokens", "total_tokens")
    return LLMUsage(**{k: usage[k] for k in fields if isinstance(usage.get(k), int)})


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
        self._semaphore = asyncio.Semaphore(settings.llm_max_concurrency)

    def _get_http_client(self) -> httpx.AsyncClient:
        if self._http_client is None:
            self._http_client = httpx.AsyncClient(timeout=self._settings.llm_timeout_seconds)
        return self._http_client

    async def aclose(self) -> None:
        """Zamyka klienta HTTP, jeśli provider sam go utworzył."""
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
        if self._settings.llm_enable_thinking is not None:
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
            raise LLMBusyError(
                "Limit zapytań do modelu AI został wyczerpany. Spróbuj ponownie za chwilę.",
                retry_after=parse_retry_after(response.headers.get("Retry-After")),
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
        logger.warning("Serwer LLM zwrócił HTTP %s: %s", status, snippet)
        raise LLMUpstreamError(
            f"Serwer LLM zwrócił błąd HTTP {status}: {snippet}", status_code=status
        )

    async def _post_completion(self, messages: list[dict[str, Any]]) -> dict[str, Any]:
        url = f"{self._settings.llm_base_url.rstrip('/')}/chat/completions"
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if self._settings.llm_api_key:
            headers["Authorization"] = f"Bearer {self._settings.llm_api_key}"

        try:
            response = await self._get_http_client().post(
                url,
                headers=headers,
                json=self._build_payload(messages),
                timeout=self._settings.llm_timeout_seconds,
            )
        except httpx.TimeoutException as exc:
            raise LLMTimeoutError(
                f"Przekroczono czas oczekiwania ({self._settings.llm_timeout_seconds} s) na LLM."
            ) from exc
        except httpx.HTTPError as exc:
            raise LLMUpstreamError(f"Błąd połączenia z serwerem LLM: {exc}") from exc

        self._raise_for_status(response)

        try:
            data = response.json()
        except json.JSONDecodeError as exc:
            raise LLMResponseError("Odpowiedź HTTP z serwera LLM nie jest poprawnym JSON.") from exc
        if not isinstance(data, dict):
            raise LLMResponseError("Odpowiedź HTTP z serwera LLM musi być obiektem JSON.")
        return data

    async def _acquire_slot(self) -> None:
        try:
            await asyncio.wait_for(
                self._semaphore.acquire(),
                timeout=self._settings.llm_queue_timeout_seconds,
            )
        except TimeoutError as exc:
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

        content, finish_reason = _extract_message_text(data)
        answer = strip_thinking(content)
        if not answer:
            hint = " (limit max_tokens zużyty na rozumowanie?)" if finish_reason == "length" else ""
            raise LLMResponseError(f"Model LLM zwrócił pustą odpowiedź{hint}.")

        model = data.get("model")
        return LLMResult(
            answer=answer,
            model=model if isinstance(model, str) and model else self._settings.llm_model,
            finish_reason=finish_reason if isinstance(finish_reason, str) else None,
            usage=_extract_usage(data),
        )

