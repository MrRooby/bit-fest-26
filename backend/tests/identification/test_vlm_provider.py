"""Testy adaptera OpenAI-compatible VLM z użyciem httpx.MockTransport."""

import json
from pathlib import Path

import httpx
import pytest

from app.modules.identification.ai.base import (
    VLMProviderError,
    VLMResponseParseError,
    VLMTimeoutError,
)
from app.modules.identification.ai.vlm_provider import OpenAICompatibleVLMProvider
from app.modules.identification.config import IdentificationSettings


def _settings(**overrides) -> IdentificationSettings:
    base = IdentificationSettings(_env_file=None)
    return base.model_copy(update=overrides)


def _dummy_image(tmp_path: Path) -> Path:
    path = tmp_path / "sample.jpg"
    path.write_bytes(b"\xff\xd8\xff\xe0dummy-jpeg-bytes")
    return path


async def test_analyze_image_parses_clean_json_and_enriches_links(tmp_path: Path) -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["body"] = json.loads(request.content.decode("utf-8"))
        content = json.dumps(
            {
                "summary": "Płytka zasilacza 5V.",
                "detected_device_name": None,
                "detections": [
                    {
                        "component_type": "regulator_napiecia",
                        "name": "Regulator LM7805",
                        "manufacturer": "Texas Instruments",
                        "mpn": "LM7805",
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
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(_dummy_image(tmp_path), "pcb")

    assert captured["url"] == "http://localhost:11434/v1/chat/completions"
    assert captured["body"]["model"] == "qwen3-vl:4b-instruct"
    assert captured["body"]["response_format"] == {"type": "json_object"}
    assert result.summary == "Płytka zasilacza 5V."
    assert len(result.detections) == 1
    det = result.detections[0]
    assert det.mpn == "LM7805"
    assert det.bbox is not None
    assert det.bbox.w == pytest.approx(0.3)
    assert det.datasheet_url == "https://www.alldatasheet.com/view.jsp?Searchword=LM7805"


async def test_analyze_image_strips_think_blocks_fences_and_drops_invalid_bbox(
    tmp_path: Path,
) -> None:
    raw_content = """<think>Analizuję układ i złącza...</think>
```json
{
  "summary": "Stary router Wi-Fi.",
  "detected_device_name": "TP-Link WR740N",
  "detections": [
    {
      "component_type": "zasilacz",
      "name": "Przetwornica step-down",
      "mpn": "",
      "ocr_marking": "A7",
      "function_description": "Obniża napięcie zasilania.",
      "confidence": 1.25,
      "bbox": {"x": 5.0, "y": 0.1, "w": 0.2, "h": 0.2}
    }
  ]
}
```"""

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": raw_content}}]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(_dummy_image(tmp_path), "device")

    assert result.detected_device_name == "TP-Link WR740N"
    det = result.detections[0]
    assert det.mpn is None
    assert det.confidence == 1.0
    assert det.bbox is None  # Niepoprawny bbox bezpiecznie zdegradowany do None
    assert det.smd_lookup_url == "https://www.smdcode.net/en/smd-code/A7"


async def test_analyze_image_retries_without_response_format_when_unsupported(
    tmp_path: Path,
) -> None:
    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        calls.append(body)
        if len(calls) == 1:
            return httpx.Response(400, text="Unsupported parameter: response_format")
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": '{"summary": "Płytka testowa", "detections": []}'
                        }
                    }
                ]
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        result = await provider.analyze_image(_dummy_image(tmp_path), "pcb")

    assert len(calls) == 2
    assert "response_format" in calls[0]
    assert "response_format" not in calls[1]
    assert result.summary == "Płytka testowa"


async def test_analyze_image_maps_http_timeout_and_parse_errors(tmp_path: Path) -> None:
    image_path = _dummy_image(tmp_path)

    def error_500(_: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="Internal error")

    async with httpx.AsyncClient(transport=httpx.MockTransport(error_500)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        with pytest.raises(VLMProviderError):
            await provider.analyze_image(image_path, "pcb")

    def bad_json(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": "to nie jest json"}}]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(bad_json)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        with pytest.raises(VLMResponseParseError):
            await provider.analyze_image(image_path, "pcb")

    def timeout(_: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timeout")

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout)) as client:
        provider = OpenAICompatibleVLMProvider(_settings(), http_client=client)
        with pytest.raises(VLMTimeoutError):
            await provider.analyze_image(image_path, "pcb")
