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
from app.modules.identification.ai.prompts import build_crop_ocr_prompts, build_prompts
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.schemas import ScanType, VLMScanResult

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)
_TRUNCATED_SUMMARY_FALLBACK = "Częściowy wynik analizy (odpowiedź modelu została ucięta)."
# Ponowna próba po JSON-ie niezgodnym ze schematem: inna temperatura i wprost nazwany błąd,
# bo identyczne żądanie przy temperaturze ~0 zwraca niemal identyczną odpowiedź.
RETRY_MIN_TEMPERATURE = 0.3
RETRY_USER_HINT = (
    "Poprzednia odpowiedź nie była poprawnym JSON zgodnym ze schematem. "
    "Zwróć wyłącznie jeden obiekt JSON ze wszystkimi wymaganymi kluczami."
)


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
    if start != -1:
        return cleaned[start:]
    return cleaned


def _repair_truncated_json(raw_json: str) -> str | None:
    """Próbuje domknąć ucięty JSON z VLM, zachowując kompletne detekcje."""
    stripped = raw_json.strip()
    if not stripped.startswith("{"):
        return None

    try:
        json.loads(stripped)
        return None
    except json.JSONDecodeError:
        pass

    stack: list[str] = []
    in_string = False
    escape = False
    cut_points: list[tuple[int, list[str]]] = []

    for idx, ch in enumerate(stripped):
        if in_string:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            continue

        if ch == '"':
            in_string = True
        elif ch in ("{", "["):
            stack.append(ch)
        elif ch in ("}", "]"):
            expected_open = "{" if ch == "}" else "["
            if stack and stack[-1] == expected_open:
                stack.pop()
            cut_points.append((idx + 1, list(stack)))
        elif ch == ",":
            cut_points.append((idx, list(stack)))

    if not in_string:
        cut_points.append((len(stripped), list(stack)))

    for pos, open_stack in reversed(cut_points):
        closing = "".join("}" if opener == "{" else "]" for opener in reversed(open_stack))
        candidate = stripped[:pos] + closing
        try:
            data = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if not isinstance(data, dict):
            continue

        detections = data.get("detections")
        has_detections = isinstance(detections, list) and len(detections) > 0
        summary_val = data.get("summary")
        has_summary = isinstance(summary_val, str) and bool(summary_val.strip())

        if not has_summary:
            if not has_detections:
                continue
            data["summary"] = _TRUNCATED_SUMMARY_FALLBACK

        return json.dumps(data, ensure_ascii=False)

    return None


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
        self._supports_frequency_penalty = settings.vlm_frequency_penalty > 0.0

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
        include_frequency_penalty: bool = False,
        extra_params: dict[str, Any] | None = None,
        is_retry: bool = False,
    ) -> dict[str, Any]:
        system_prompt, user_prompt = build_prompts(scan_type)
        temperature = self._settings.vlm_temperature
        if is_retry:
            user_prompt = f"{user_prompt} {RETRY_USER_HINT}"
            temperature = max(temperature, RETRY_MIN_TEMPERATURE)
        payload: dict[str, Any] = {
            "model": self._settings.vlm_model,
            "temperature": temperature,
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
        if include_frequency_penalty:
            payload["frequency_penalty"] = self._settings.vlm_frequency_penalty
        if extra_params:
            payload.update(extra_params)
        return payload

    async def _post_completion(
        self,
        client: httpx.AsyncClient,
        *,
        image_b64: str,
        scan_type: ScanType,
        is_retry: bool = False,
    ) -> dict[str, Any]:
        url = f"{self._settings.vlm_base_url.rstrip('/')}/chat/completions"
        headers = {"Content-Type": "application/json"}
        api_key = self._settings.vlm_api_key.strip()
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        include_response_format = self._supports_response_format
        include_disable_thinking = self._supports_disable_thinking
        include_frequency_penalty = self._supports_frequency_penalty
        retried_repeat_limit = False
        extra_params: dict[str, Any] | None = None
        timeout = self._settings.vlm_timeout_seconds

        response: httpx.Response | None = None
        for _ in range(5):
            payload = self._build_payload(
                image_b64=image_b64,
                scan_type=scan_type,
                include_response_format=include_response_format,
                include_disable_thinking=include_disable_thinking,
                include_frequency_penalty=include_frequency_penalty,
                extra_params=extra_params,
                is_retry=is_retry,
            )
            response = await client.post(url, headers=headers, json=payload, timeout=timeout)
            if response.status_code == 500 and not retried_repeat_limit:
                if "repeat limit" in response.text.lower():
                    retried_repeat_limit = True
                    extra_params = {"temperature": 0.0, "frequency_penalty": 0.3}
                    continue
            if response.status_code not in (400, 422):
                break

            lowered = response.text.lower()
            if include_response_format and "response_format" in lowered:
                include_response_format = False
                self._supports_response_format = False
                continue
            if include_frequency_penalty and "frequency_penalty" in lowered:
                include_frequency_penalty = False
                self._supports_frequency_penalty = False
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

    async def _request_and_parse(
        self, *, image_b64: str, scan_type: ScanType, is_retry: bool = False
    ) -> VLMScanResult:
        """Jedno wywołanie modelu: żądanie HTTP, wyciągnięcie i walidacja JSON."""
        try:
            raw_response = await self._post_completion(
                self._get_http_client(),
                image_b64=image_b64,
                scan_type=scan_type,
                is_retry=is_retry,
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
            repaired = _repair_truncated_json(json_payload)
            if repaired is not None:
                try:
                    return VLMScanResult.model_validate_json(repaired)
                except ValidationError:
                    pass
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
            for attempt in range(self.MAX_PARSE_ATTEMPTS):
                try:
                    parsed = await self._request_and_parse(
                        image_b64=image_b64, scan_type=scan_type, is_retry=attempt > 0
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

    async def refine_crop_ocr(self, crop_bytes: bytes) -> dict[str, Any] | None:
        """Drugi przebieg OCR na pojedynczym wycinku (w razie błędu zwraca None)."""
        image_b64 = base64.b64encode(crop_bytes).decode("ascii")
        system_prompt, user_prompt = build_crop_ocr_prompts()
        url = f"{self._settings.vlm_base_url.rstrip('/')}/chat/completions"
        headers = {"Content-Type": "application/json"}
        api_key = self._settings.vlm_api_key.strip()
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        payload: dict[str, Any] = {
            "model": self._settings.vlm_model,
            "temperature": 0.0,
            "max_tokens": 160,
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
        if self._supports_response_format:
            payload["response_format"] = {"type": "json_object"}
        if self._supports_disable_thinking:
            payload["chat_template_kwargs"] = {"enable_thinking": False}

        try:
            await self._acquire_slot()
        except VLMBusyError:
            return None
        try:
            response = await self._get_http_client().post(
                url,
                headers=headers,
                json=payload,
                timeout=min(self._settings.vlm_timeout_seconds, 20.0),
            )
            if response.status_code >= 400:
                return None
            content = _extract_message_text(response.json())
            parsed = json.loads(_extract_json_payload(content))
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None
        finally:
            self._semaphore.release()

