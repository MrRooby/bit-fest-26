"""Testy adaptera OpenAI-compatible VLM z użyciem httpx.MockTransport."""

import asyncio
import json

import httpx
import pytest

from app.modules.identification.ai.base import (
    VLMBusyError,
    VLMProviderError,
    VLMResponseParseError,
    VLMTimeoutError,
)
from app.modules.identification.ai.prompts import (
    build_crop_ocr_prompts,
    build_prompts,
)
from app.modules.identification.ai.vlm_provider import (
    RETRY_MIN_TEMPERATURE,
    RETRY_USER_HINT,
    OpenAICompatibleVLMProvider,
)
from app.modules.identification.schemas import SUMMARY_FALLBACK, VLMDetectionItem
from app.modules.identification.config import IdentificationSettings

IMAGE_BYTES = b"\xff\xd8\xff\xe0dummy-jpeg-bytes"


def _settings(**overrides) -> IdentificationSettings:
    base = IdentificationSettings(_env_file=None)
    return base.model_copy(update=overrides)


def _completion(content: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


_VALID_CONTENT = json.dumps({"summary": "Płytka testowa", "detections": []})


async def test_analyze_image_parses_clean_json_and_enriches_links() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["body"] = json.loads(request.content.decode("utf-8"))
        content = json.dumps(
            {
                "summary": "Płytka zasilacza 5V.",
                "device_manufacturer": None,
                "device_model": None,
                "detections": [
                    {
                        "category": "zasilanie",
                        "name": "Regulator LM7805",
                        "manufacturer": "Texas Instruments",
                        "part_number": "LM7805",
                        "package_type": "TO-220",
                        "ocr_marking": "LM7805CT",
                        "function_description": "Stabilizator liniowy 5V.",
                        "reusability_note": "Warto odzyskać do prostych zasilaczy.",
                        "confidence": 0.94,
                        "bbox": {"x": 0.1, "y": 0.2, "w": 0.3, "h": 0.4},
                    }
                ],
            }
        )
        return _completion(content)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert captured["url"] == "http://localhost:11434/v1/chat/completions"
    assert captured["body"]["model"] == "qwen3-vl:4b-instruct"
    assert captured["body"]["response_format"] == {"type": "json_object"}
    assert captured["body"]["chat_template_kwargs"] == {"enable_thinking": False}
    image_url = captured["body"]["messages"][1]["content"][1]["image_url"]["url"]
    assert image_url.startswith("data:image/jpeg;base64,")
    assert result.summary == "Płytka zasilacza 5V."
    assert result.model_used == "qwen3-vl:4b-instruct"
    det = result.detections[0]
    assert det.part_number == "LM7805"
    assert det.category == "zasilanie"
    assert det.bbox is not None
    assert det.bbox.w == pytest.approx(0.3)
    assert (
        det.alldatasheet_search_url
        == "https://www.alldatasheet.com/view.jsp?Searchword=LM7805"
    )


async def test_analyze_image_strips_think_blocks_fences_and_rescales_bbox() -> None:
    raw_content = """<think>Analizuję układ i złącza...</think>
```json
{
  "summary": "Stary router Wi-Fi.",
  "device_manufacturer": "TP-Link",
  "device_model": "TL-WR740N",
  "detections": [
    {
      "category": "moduł",
      "name": "Przetwornica step-down",
      "part_number": "",
      "ocr_marking": "A7",
      "function_description": "Obniża napięcie zasilania.",
      "confidence": 1.25,
      "bbox": [500, 100, 700, 300]
    }
  ]
}
```"""

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda _: _completion(raw_content))
    ) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "device")

    assert result.device_manufacturer == "TP-Link"
    assert result.device_model == "TL-WR740N"
    det = result.detections[0]
    assert det.part_number is None
    assert det.confidence == 1.0
    assert det.bbox is not None
    assert (det.bbox.x, det.bbox.y, det.bbox.w, det.bbox.h) == pytest.approx((0.5, 0.1, 0.2, 0.2))
    assert det.smd_lookup_url == "https://www.smdcode.net/en/smd-code/A7"


async def test_analyze_image_retries_without_response_format_when_unsupported() -> None:
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content.decode("utf-8")))
        if len(calls) == 1:
            return httpx.Response(400, text="Unsupported parameter: response_format")
        return _completion(_VALID_CONTENT)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert len(calls) == 2
    assert "response_format" in calls[0]
    assert "response_format" not in calls[1]
    assert result.summary == "Płytka testowa"


async def test_analyze_image_asks_again_once_after_invalid_json() -> None:
    responses = iter(["to nie jest json", _VALID_CONTENT])
    calls = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return _completion(next(responses))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert calls == 2
    assert result.summary == "Płytka testowa"


async def test_analyze_image_gives_up_after_two_invalid_responses() -> None:
    calls = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        # Detekcja bez wymaganych pól (category, name, confidence) jest niezgodna ze schematem.
        return _completion('{"summary": "Płytka.", "detections": [{"bbox": [1, 2, 3, 4]}]}')

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        with pytest.raises(VLMResponseParseError):
            await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert calls == OpenAICompatibleVLMProvider.MAX_PARSE_ATTEMPTS


async def test_analyze_image_does_not_retry_http_errors_and_timeouts() -> None:
    calls = 0

    def error_500(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(500, text="Internal error")

    async with httpx.AsyncClient(transport=httpx.MockTransport(error_500)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        with pytest.raises(VLMProviderError) as exc_info:
            await provider.analyze_image(IMAGE_BYTES, "pcb")
    assert type(exc_info.value) is VLMProviderError
    assert calls == 1

    def timeout(_: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timeout")

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        with pytest.raises(VLMTimeoutError):
            await provider.analyze_image(IMAGE_BYTES, "pcb")


async def test_analyze_image_raises_busy_when_queue_wait_exceeds_limit() -> None:
    release = asyncio.Event()

    async def slow_handler(_: httpx.Request) -> httpx.Response:
        await release.wait()
        return _completion(_VALID_CONTENT)

    settings = _settings(vlm_max_concurrency=1, vlm_queue_timeout_seconds=0.05)
    async with httpx.AsyncClient(transport=httpx.MockTransport(slow_handler)) as client:
        provider = OpenAICompatibleVLMProvider(settings, http_client=client)
        first = asyncio.create_task(provider.analyze_image(IMAGE_BYTES, "pcb"))
        await asyncio.sleep(0.01)  # pierwsze żądanie zajmuje jedyny slot

        with pytest.raises(VLMBusyError):
            await provider.analyze_image(IMAGE_BYTES, "pcb")

        release.set()
        assert (await first).summary == "Płytka testowa"
        # Slot został zwolniony: kolejne żądanie przechodzi.
        assert (await provider.analyze_image(IMAGE_BYTES, "pcb")).summary == "Płytka testowa"


async def test_provider_reuses_own_client_and_closes_it() -> None:
    provider = OpenAICompatibleVLMProvider(_settings())
    client = provider._get_http_client()
    assert provider._get_http_client() is client

    await provider.aclose()
    assert client.is_closed


async def test_analyze_image_retries_without_chat_template_kwargs_when_unsupported() -> None:
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content.decode("utf-8")))
        if len(calls) == 1:
            return httpx.Response(422, text="Extra inputs are not permitted: chat_template_kwargs")
        return _completion(_VALID_CONTENT)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert len(calls) == 2
    assert calls[0]["chat_template_kwargs"] == {"enable_thinking": False}
    assert "chat_template_kwargs" not in calls[1]
    assert result.summary == "Płytka testowa"


async def test_provider_does_not_close_injected_client() -> None:
    async with httpx.AsyncClient() as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        await provider.aclose()
        assert not client.is_closed


async def test_provider_caches_unsupported_params_and_omits_empty_auth_header() -> None:
    captured_headers: list[httpx.Headers] = []
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_headers.append(request.headers)
        calls.append(json.loads(request.content.decode("utf-8")))
        if len(calls) == 1:
            return httpx.Response(400, text="Unsupported parameter: response_format")
        if len(calls) == 2:
            return httpx.Response(422, text="Unexpected field: chat_template_kwargs")
        return _completion(_VALID_CONTENT)

    settings = _settings(vlm_api_key="   ", vlm_disable_thinking=True)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(settings, http_client=client)
        first = await provider.analyze_image(IMAGE_BYTES, "pcb")
        second = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert first.summary == "Płytka testowa"
    assert second.summary == "Płytka testowa"
    # Pierwsze żądanie wymagało 3 prób (odrzucenie response_format i chat_template_kwargs),
    # drugie żądanie zapamiętało flagi i wysłało tylko 1 zapytanie HTTP.
    assert len(calls) == 4
    assert "response_format" not in calls[3]
    assert "chat_template_kwargs" not in calls[3]
    assert all("authorization" not in {k.lower() for k in h.keys()} for h in captured_headers)


async def test_analyze_image_repairs_truncated_json_without_second_request() -> None:
    calls = 0
    truncated = (
        '{"device_manufacturer": "Arduino", "device_model": "UNO R3", '
        '"detections": ['
        '{"bbox": [100, 100, 300, 300], "package_type": "DIP-28", '
        '"ocr_marking": "ATMEGA328P", "part_number": "ATMEGA328P", '
        '"manufacturer": "Microchip", "category": "mikrokontroler", '
        '"name": "Mikrokontroler AVR", "function_description": "Steruje płytką.", '
        '"confidence": 0.95}, '
        '{"bbox": [400, 100, 500, 200], "name": "Ucięta detekcja'
    )

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return _completion(truncated)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert calls == 1
    assert len(result.detections) == 1
    assert result.detections[0].part_number == "ATMEGA328P"
    assert "ucięta" in result.summary.casefold()

    # Przypadek z uciętym `summary` na końcu (układ v6).
    calls_summary = 0
    truncated_summary = (
        '{"device_manufacturer": null, "device_model": null, "detections": ['
        '{"bbox": [10, 10, 50, 50], "category": "zasilanie", "name": "LM7805", '
        '"part_number": "LM7805", "function_description": "Stabilizator.", "confidence": 0.9}], '
        '"summary": "Płytka z uciętym opis'
    )

    def handler_summary(_: httpx.Request) -> httpx.Response:
        nonlocal calls_summary
        calls_summary += 1
        return _completion(truncated_summary)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler_summary)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        res2 = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert calls_summary == 1
    assert len(res2.detections) == 1
    assert res2.detections[0].part_number == "LM7805"


async def test_analyze_image_retries_once_on_repeat_limit_500() -> None:
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content.decode("utf-8")))
        if len(calls) == 1:
            return httpx.Response(
                500,
                text='{"error":{"message":"prediction aborted, token repeat limit reached"}}',
            )
        return _completion(_VALID_CONTENT)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert len(calls) == 2
    assert calls[1]["temperature"] == 0.0
    assert calls[1]["frequency_penalty"] == 0.3
    assert result.summary == "Płytka testowa"

async def test_analyze_image_retries_without_frequency_penalty_when_unsupported() -> None:
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content.decode("utf-8")))
        if len(calls) == 1:
            return httpx.Response(400, text="Unsupported parameter: frequency_penalty")
        return _completion(_VALID_CONTENT)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(
            _settings(vlm_frequency_penalty=0.25), http_client=client
        )
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert len(calls) == 2
    assert "frequency_penalty" in calls[0]
    assert "frequency_penalty" not in calls[1]
    assert result.summary == "Płytka testowa"


# --- Regresje: parsowanie odpowiedzi VLM --------------------------------------------------

_ONE_DETECTION = {
    "category": "zasilanie",
    "name": "Stabilizator",
    "function_description": "Daje stałe 5 V.",
    "confidence": 0.9,
    "part_number": "7805",
    "bbox": [100, 200, 300, 500],
}


@pytest.mark.parametrize(
    "wrap",
    [
        lambda body: f"```json\n{body}\n```",
        lambda body: f"Oto wynik analizy:\n{body}\nMam nadzieję, że pomogłem.",
        lambda body: f"<think>Widzę stabilizator.</think>\n{body}",
        lambda body: f"<think>rozumowanie</think>Proszę:\n```\n{body}\n```",
    ],
)
async def test_analyze_image_extracts_json_from_noisy_wrappers(wrap) -> None:
    body = json.dumps({"summary": "Zasilacz.", "detections": [_ONE_DETECTION]}, ensure_ascii=False)

    def handler(_: httpx.Request) -> httpx.Response:
        return _completion(wrap(body))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert result.detections[0].part_number == "7805"
    assert result.detections[0].bbox is not None
    assert result.detections[0].bbox.x == pytest.approx(0.1)


async def test_analyze_image_accepts_missing_summary_without_second_request() -> None:
    calls = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return _completion(json.dumps({"detections": [_ONE_DETECTION]}))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(IMAGE_BYTES, "pcb")

    assert calls == 1
    assert result.summary == SUMMARY_FALLBACK
    assert len(result.detections) == 1


async def test_analyze_image_retry_changes_temperature_and_names_the_error() -> None:
    bodies: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request.content.decode("utf-8")))
        if len(bodies) == 1:
            return _completion("to nie jest JSON")
        return _completion(_VALID_CONTENT)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(
            _settings(vlm_temperature=0.1), http_client=client
        )
        await provider.analyze_image(IMAGE_BYTES, "pcb")

    first_text = bodies[0]["messages"][1]["content"][0]["text"]
    retry_text = bodies[1]["messages"][1]["content"][0]["text"]
    assert bodies[0]["temperature"] == pytest.approx(0.1)
    assert RETRY_USER_HINT not in first_text
    assert bodies[1]["temperature"] == pytest.approx(RETRY_MIN_TEMPERATURE)
    assert retry_text.endswith(RETRY_USER_HINT)


async def test_refine_crop_ocr_returns_parsed_dict_from_fenced_json() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return _completion('```json\n{"ocr_marking": "NE555P 2318", "part_number": "NE555P"}\n```')

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        patch = await provider.refine_crop_ocr(IMAGE_BYTES)

    assert patch == {"ocr_marking": "NE555P 2318", "part_number": "NE555P"}


# --- Regresje: spójność promptów z parserem -----------------------------------------------

# Pola uzupełniane deterministycznie przez backend, których VLM nie generuje.
_BACKEND_ONLY_FIELDS = {"alldatasheet_search_url", "smd_lookup_url"}


@pytest.mark.parametrize("scan_type", ["pcb", "device"])
def test_prompt_schema_lists_exactly_the_parser_fields(scan_type: str) -> None:
    system_prompt, _ = build_prompts(scan_type)  # type: ignore[arg-type]
    for field in set(VLMDetectionItem.model_fields) - _BACKEND_ONLY_FIELDS:
        assert f'"{field}":' in system_prompt, field
    for field in ("device_manufacturer", "device_model", "detections", "summary"):
        assert f'"{field}":' in system_prompt, field
    for field in _BACKEND_ONLY_FIELDS:
        assert field not in system_prompt


@pytest.mark.parametrize("scan_type", ["pcb", "device"])
def test_prompt_schema_has_no_example_numbers_to_copy(scan_type: str) -> None:
    system_prompt, _ = build_prompts(scan_type)  # type: ignore[arg-type]
    assert '"bbox":[x1,y1,x2,y2]' in system_prompt
    assert '"confidence":0.' not in system_prompt


@pytest.mark.parametrize("scan_type", ["pcb", "device"])
def test_prompt_covers_ocr_confusions_dates_and_image_injection(scan_type: str) -> None:
    system_prompt, _ = build_prompts(scan_type)  # type: ignore[arg-type]
    for needle in ("0/O", "1/I/l", "5/S", "8/B", "YYWW", "LOT", "nie polecenia", "0..1000"):
        assert needle in system_prompt, needle


def test_device_prompt_separates_model_from_serial_and_ean() -> None:
    system_prompt, _ = build_prompts("device")
    for needle in ("S/N", "FCC ID", "EAN"):
        assert needle in system_prompt


def test_crop_prompt_requests_only_fields_the_service_reads() -> None:
    system_prompt, _ = build_crop_ocr_prompts()
    for field in ("ocr_marking", "part_number", "manufacturer", "package_type"):
        assert f'"{field}":' in system_prompt
    assert "confidence" not in system_prompt
    assert "YYWW" in system_prompt
