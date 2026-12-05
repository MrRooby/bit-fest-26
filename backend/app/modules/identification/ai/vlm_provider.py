"""Adapter OpenAI-compatible VLM (Ollama, vLLM w Colabie, OpenRouter, Gemini)."""

import asyncio
import base64
import json
import re
from typing import Any

import httpx
from pydantic import ValidationError

from app.modules.identification.ai.base import (
    VLMBusyError,
    VLMProviderError,
    VLMResponseParseError,
    VLMTimeoutError,
)
from app.modules.identification.ai.datasheet import enrich_scan_result_links
from app.modules.identification.ai.prompts import build_prompts
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.schemas import ScanType, VLMScanResult

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)


def _extract_json_payload(raw_content: str) -> str:
    """Czyści odpowiedź modelu z tagów <think>, bloków markdown i otaczającego tekstu."""
    cleaned = _THINK_BLOCK_RE.sub("", raw_content).strip()

    fence_match = _CODE_FENCE_RE.search(cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


def _extract_message_text(response_data: dict[str, Any]) -> str:
    """Wyciąga treść tekstową pierwszej odpowiedzi modelu ze struktury OpenAI."""
    try:
        message = response_data["choices"][0]["message"]
        content = message["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise VLMResponseParseError("Nieoczekiwana struktura odpowiedzi z API VLM.") from exc

    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = [
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        ]
        joined = "\n".join(p for p in parts if p).strip()
        if joined:
            return joined

    raise VLMResponseParseError("Brak treści tekstowej w odpowiedzi modelu VLM.")


class OpenAICompatibleVLMProvider:
    """Klient VLM wykorzystujący wspólny endpoint /v1/chat/completions.

    Instancja powinna być jedna na proces (singleton w `lifespan` FastAPI), bo semafor
    ogranicza liczbę równoległych inferencji dla całego backendu.
    """

    # Ile razy łącznie pytamy model, gdy zwraca JSON niezgodny ze schematem.
    MAX_PARSE_ATTEMPTS = 2

    def __init__(
        self,
        settings: IdentificationSettings,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._http_client = http_client
        self._owns_http_client = http_client is None
        self._semaphore = asyncio.Semaphore(settings.vlm_max_concurrency)
        self._supports_response_format = True
        self._supports_disable_thinking = settings.vlm_disable_thinking

    def _get_http_client(self) -> httpx.AsyncClient:
        if self._http_client is None:
            self._http_client = httpx.AsyncClient(timeout=self._settings.vlm_timeout_seconds)
        return self._http_client

    async def aclose(self) -> None:
        """Zamyka klienta HTTP, jeśli provider sam go utworzył."""
        if self._owns_http_client and self._http_client is not None:
            await self._http_client.aclose()
            self._http_client = None

    def _build_payload(
        self,
        *,
        image_b64: str,
        scan_type: ScanType,
        include_response_format: bool,
        include_disable_thinking: bool = False,
    ) -> dict[str, Any]:
        system_prompt, user_prompt = build_prompts(scan_type)
        payload: dict[str, Any] = {
            "model": self._settings.vlm_model,
            "temperature": self._settings.vlm_temperature,
            "max_tokens": self._settings.vlm_max_tokens,
            "messages": [
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": user_prompt},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/jpeg;base64,{image_b64}"},
                        },
                    ],
                },
            ],
        }
        if include_response_format:
            payload["response_format"] = {"type": "json_object"}
        if include_disable_thinking:
            payload["chat_template_kwargs"] = {"enable_thinking": False}
        return payload

    async def _post_completion(
        self,
        client: httpx.AsyncClient,
        *,
        image_b64: str,
        scan_type: ScanType,
    ) -> dict[str, Any]:
        url = f"{self._settings.vlm_base_url.rstrip('/')}/chat/completions"
        headers = {"Content-Type": "application/json"}
        api_key = self._settings.vlm_api_key.strip()
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        include_response_format = self._supports_response_format
        include_disable_thinking = self._supports_disable_thinking
        timeout = self._settings.vlm_timeout_seconds

        response: httpx.Response | None = None
        for _ in range(3):
            payload = self._build_payload(
                image_b64=image_b64,
                scan_type=scan_type,
                include_response_format=include_response_format,
                include_disable_thinking=include_disable_thinking,
            )
            response = await client.post(url, headers=headers, json=payload, timeout=timeout)
            if response.status_code not in (400, 422):
                break

            lowered = response.text.lower()
            if include_response_format and "response_format" in lowered:
                include_response_format = False
                self._supports_response_format = False
                continue
            if include_disable_thinking and any(
                kw in lowered
                for kw in ("chat_template_kwargs", "enable_thinking", "extra", "unknown", "unexpected")
            ):
                include_disable_thinking = False
                self._supports_disable_thinking = False
                continue
            break

        assert response is not None

        if response.status_code >= 400:
            snippet = response.text[:300].strip()
            raise VLMProviderError(
                f"Serwer VLM zwrócił błąd HTTP {response.status_code}: {snippet}"
            )

        try:
            data = response.json()
        except json.JSONDecodeError as exc:
            raise VLMResponseParseError("Odpowiedź HTTP z serwera VLM nie jest poprawnym JSON.") from exc

        if not isinstance(data, dict):
            raise VLMResponseParseError("Odpowiedź HTTP z serwera VLM musi być obiektem JSON.")
        return data

    async def _request_and_parse(self, *, image_b64: str, scan_type: ScanType) -> VLMScanResult:
        """Jedno wywołanie modelu: żądanie HTTP, wyciągnięcie i walidacja JSON."""
        try:
            raw_response = await self._post_completion(
                self._get_http_client(),
                image_b64=image_b64,
                scan_type=scan_type,
            )
        except httpx.TimeoutException as exc:
            raise VLMTimeoutError(
                f"Przekroczono czas oczekiwania ({self._settings.vlm_timeout_seconds} s) na VLM."
            ) from exc
        except httpx.HTTPError as exc:
            raise VLMProviderError(f"Błąd połączenia z serwerem VLM: {exc}") from exc

        content = _extract_message_text(raw_response)
        json_payload = _extract_json_payload(content)
        try:
            return VLMScanResult.model_validate_json(json_payload)
        except ValidationError as exc:
            raise VLMResponseParseError(
                f"Model VLM zwrócił JSON niezgodny ze schematem: {exc}"
            ) from exc

    async def _acquire_slot(self) -> None:
        try:
            async with asyncio.timeout(self._settings.vlm_queue_timeout_seconds):
                await self._semaphore.acquire()
        except TimeoutError as exc:
            raise VLMBusyError(
                "Model AI jest zajęty innymi analizami. Spróbuj ponownie za chwilę."
            ) from exc

    async def analyze_image(self, image_bytes: bytes, scan_type: ScanType) -> VLMScanResult:
        """Wysyła przygotowany obraz JPEG do VLM i zwraca zwalidowany wynik z linkami.

        Przy odpowiedzi niezgodnej ze schematem pyta model jeszcze raz (łącznie
        `MAX_PARSE_ATTEMPTS` prób). Błędów HTTP i timeoutów nie ponawia.
        """
        image_b64 = base64.b64encode(image_bytes).decode("ascii")

        await self._acquire_slot()
        try:
            last_error: VLMResponseParseError | None = None
            for _ in range(self.MAX_PARSE_ATTEMPTS):
                try:
                    parsed = await self._request_and_parse(
                        image_b64=image_b64, scan_type=scan_type
                    )
                except VLMResponseParseError as exc:
                    last_error = exc
                    continue
                enriched = enrich_scan_result_links(parsed)
                return enriched.model_copy(
                    update={"model_used": self._settings.vlm_model}
                )
        finally:
            self._semaphore.release()

        assert last_error is not None
        raise last_error

