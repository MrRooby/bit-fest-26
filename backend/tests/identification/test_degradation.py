"""Testy degradacji modułu identyfikacji (wyłączone AI, brak Ollamy, fallback, awaria DB)."""

import json
from io import BytesIO

import httpx
from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.modules.identification.ai.fallback_provider import FallbackVLMProvider
from app.modules.identification.ai.vlm_provider import OpenAICompatibleVLMProvider
from app.modules.identification.config import IdentificationSettings


def _sample_jpeg() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (64, 64), color=(15, 110, 200)).save(buf, format="JPEG")
    return buf.getvalue()


def _settings(**overrides) -> IdentificationSettings:
    base = IdentificationSettings(_env_file=None, identification_enabled=True)
    return base.model_copy(update=overrides)


class _BrokenCatalogLookup:
    """Symuluje awarię bazy danych MariaDB podczas wyszukiwania."""

    async def find_component(self, part_number: str, manufacturer: str | None = None):
        raise OSError("DB down")

    async def find_device(self, manufacturer: str | None, model: str | None):
        raise OSError("DB down")


def test_degradation_when_ai_disabled() -> None:
    app = create_app(settings=_settings(identification_enabled=False))
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        status_resp = client.get("/api/identification/status")
        assert status_resp.status_code == 200
        assert status_resp.json()["enabled"] is False
        assert status_resp.json()["provider_type"] == "local"

        identify_resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
            data={"scan_type": "pcb"},
        )
        assert identify_resp.status_code == 503
        assert identify_resp.json()["error"] == "ai_disabled"


def test_degradation_when_ollama_unreachable_without_fallback() -> None:
    def unreachable_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    settings = _settings(vlm_base_url="http://ollama:11434/v1")
    http_client = httpx.AsyncClient(transport=httpx.MockTransport(unreachable_handler))
    provider = OpenAICompatibleVLMProvider(settings, http_client=http_client)

    app = create_app(settings=settings, provider=provider)
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200

        status_resp = client.get("/api/identification/status")
        assert status_resp.status_code == 200
        assert status_resp.json()["provider_type"] == "local"

        identify_resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
            data={"scan_type": "pcb"},
        )
        assert identify_resp.status_code == 502
        assert identify_resp.json()["error"] == "ai_upstream_error"


def test_degradation_uses_fallback_when_primary_ollama_unreachable() -> None:
    primary_settings = _settings(
        vlm_base_url="http://ollama:11434/v1",
        vlm_model="qwen3-vl:4b-instruct",
        vlm_fallback_base_url="https://openrouter.ai/api/v1",
        vlm_fallback_api_key="sk-or-test",
        vlm_fallback_model="google/gemma-4-31b-it:free",
    )
    fallback_settings = primary_settings.build_fallback_settings()
    assert fallback_settings is not None

    def fail_connect(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Ollama stopped", request=request)

    def ok_cloud(_: httpx.Request) -> httpx.Response:
        payload = json.dumps(
            {
                "summary": "Zasilacz z układu zapasowego.",
                "detections": [
                    {
                        "category": "regulator napięcia",
                        "name": "Stabilizator 5V",
                        "part_number": "LM7805",
                        "function_description": "Stabilizuje napięcie.",
                        "confidence": 0.9,
                    }
                ],
            }
        )
        return httpx.Response(200, json={"choices": [{"message": {"content": payload}}]})

    primary = OpenAICompatibleVLMProvider(
        primary_settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(fail_connect)),
    )
    fallback = OpenAICompatibleVLMProvider(
        fallback_settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(ok_cloud)),
    )
    combined = FallbackVLMProvider(
        primary,
        fallback,
        primary_model=primary_settings.vlm_model,
        fallback_model=fallback_settings.vlm_model,
    )

    app = create_app(settings=primary_settings, provider=combined)
    with TestClient(app) as client:
        resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
            data={"scan_type": "pcb"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["model"] == "google/gemma-4-31b-it:free"
        assert body["summary"] == "Zasilacz z układu zapasowego."
        assert body["detections"][0]["part_number"] == "LM7805"
        assert body["detections"][0]["doc_source"] == "alldatasheet_search"


def test_degradation_when_mariadb_catalog_fails_still_returns_vlm_result() -> None:
    def ok_vlm(_: httpx.Request) -> httpx.Response:
        payload = json.dumps(
            {
                "summary": "Płytka z układem NE555.",
                "device_manufacturer": "Acme",
                "device_model": "Board-1",
                "detections": [
                    {
                        "category": "układ scalony",
                        "name": "Timer NE555",
                        "part_number": "NE555",
                        "function_description": "Generuje impulsy.",
                        "confidence": 0.92,
                    }
                ],
            }
        )
        return httpx.Response(200, json={"choices": [{"message": {"content": payload}}]})

    settings = _settings()
    provider = OpenAICompatibleVLMProvider(
        settings,
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(ok_vlm)),
    )

    app = create_app(
        settings=settings,
        provider=provider,
        catalog=_BrokenCatalogLookup(),
    )
    with TestClient(app) as client:
        resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
            data={"scan_type": "pcb"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["device"]["matched_device_id"] is None
        assert body["device"]["manufacturer"] == "Acme"
        assert body["detections"][0]["matched_component_id"] is None
        assert body["detections"][0]["doc_source"] == "alldatasheet_search"
        assert (
            body["detections"][0]["doc_url"]
            == "https://www.alldatasheet.com/view.jsp?Searchword=NE555"
        )
