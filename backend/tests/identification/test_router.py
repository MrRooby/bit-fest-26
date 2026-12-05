"""Testy endpointów HTTP modułu identyfikacji przez FastAPI TestClient."""

from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.modules.identification.ai.base import (
    VLMBusyError,
    VLMProviderError,
    VLMResponseParseError,
    VLMTimeoutError,
)
from app.modules.identification.ai.prompts import PROMPT_VERSION
from app.modules.identification.catalog import (
    ComponentMatch,
    DeviceMatch,
    InMemoryCatalogLookup,
    KnownDeviceComponent,
)
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.schemas import BBox, ScanType, VLMDetectionItem, VLMScanResult


def _settings(**overrides) -> IdentificationSettings:
    base = IdentificationSettings(_env_file=None, identification_enabled=True)
    return base.model_copy(update=overrides)


def _sample_jpeg() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (64, 64), color=(10, 90, 180)).save(buf, format="JPEG")
    return buf.getvalue()


class _StubProvider:
    def __init__(self, outcome: VLMScanResult | Exception) -> None:
        self._outcome = outcome
        self.closed = False

    async def analyze_image(self, image_bytes: bytes, scan_type: ScanType) -> VLMScanResult:
        if isinstance(self._outcome, Exception):
            raise self._outcome
        return self._outcome

    async def aclose(self) -> None:
        self.closed = True


def test_status_endpoint_reflects_enabled_and_disabled_state() -> None:
    disabled_app = create_app(
        settings=_settings(identification_enabled=False, identification_max_image_mb=8),
        provider=_StubProvider(VLMScanResult(summary="ok")),
    )
    with TestClient(disabled_app) as client:
        resp = client.get("/api/identification/status")
    assert resp.status_code == 200
    assert resp.json() == {
        "enabled": False,
        "scan_types": ["pcb", "device"],
        "max_image_mb": 8,
        "provider_type": "local",
    }

    enabled_app = create_app(
        settings=_settings(
            identification_enabled=True,
            identification_max_image_mb=12,
            vlm_base_url="https://integrate.api.nvidia.com/v1",
        ),
        provider=_StubProvider(VLMScanResult(summary="ok")),
    )
    with TestClient(enabled_app) as client:
        resp = client.get("/api/identification/status")
    assert resp.status_code == 200
    assert resp.json()["enabled"] is True
    assert resp.json()["max_image_mb"] == 12
    assert resp.json()["provider_type"] == "cloud"


@pytest.mark.parametrize("scan_type", ["pcb", "device"])
def test_identify_endpoint_returns_200_with_catalog_enrichment(scan_type: ScanType) -> None:
    provider = _StubProvider(
        VLMScanResult(
            summary="Rozpoznano układ i urządzenie.",
            device_manufacturer="TP-Link",
            device_model="TL-WR740N",
            detections=[
                VLMDetectionItem(
                    category="mikrokontroler",
                    name="SoC Wi-Fi",
                    manufacturer="Qualcomm Atheros",
                    part_number="AR9331",
                    ocr_marking="AR9331-AL1A",
                    function_description="Główny układ routera.",
                    confidence=0.91,
                    bbox=BBox(x=0.2, y=0.3, w=0.1, h=0.1),
                    alldatasheet_search_url="https://www.alldatasheet.com/view.jsp?Searchword=AR9331",
                )
            ],
        )
    )
    catalog = InMemoryCatalogLookup(
        components=[
            ComponentMatch(
                id=55,
                part_number="AR9331",
                name="Qualcomm Atheros AR9331",
                manufacturer="Qualcomm Atheros",
                manufacturer_doc_url="https://example.com/ar9331.pdf",
                is_verified=True,
                vote_count=12,
            )
        ],
        devices=[
            DeviceMatch(
                id=9,
                manufacturer="TP-Link",
                model="TL-WR740N",
                is_verified=True,
                known_components=[
                    KnownDeviceComponent(
                        component_id=55,
                        part_number="AR9331",
                        name="Qualcomm Atheros AR9331",
                        quantity=1,
                        is_verified=True,
                    )
                ],
            )
        ],
    )

    app = create_app(settings=_settings(), provider=provider, catalog=catalog)
    with TestClient(app) as client:
        resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
            data={"scan_type": scan_type},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["scan_type"] == scan_type
        assert body["prompt_version"] == PROMPT_VERSION
        assert body["model"] == "qwen3-vl:4b-instruct"
        assert body["device"]["matched_device_id"] == 9
        assert body["device"]["known_components"][0]["component_id"] == 55
        det = body["detections"][0]
        assert det["matched_component_id"] == 55
        assert det["doc_source"] == "manufacturer"
        assert det["doc_url"] == "https://example.com/ar9331.pdf"
        assert det["bbox"] == {"x": 0.2, "y": 0.3, "w": 0.1, "h": 0.1}

    assert provider.closed is True


def test_identify_returns_503_ai_disabled_when_disabled() -> None:
    app = create_app(
        settings=_settings(identification_enabled=False),
        provider=_StubProvider(VLMScanResult(summary="ok")),
    )
    with TestClient(app) as client:
        resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
            data={"scan_type": "pcb"},
        )
    assert resp.status_code == 503
    assert resp.json()["error"] == "ai_disabled"


def test_identify_returns_413_when_file_exceeds_limit() -> None:
    app = create_app(
        settings=_settings(identification_max_image_mb=1),
        provider=_StubProvider(VLMScanResult(summary="ok")),
    )
    oversized = b"a" * (1 * 1024 * 1024 + 1024)
    with TestClient(app) as client:
        resp = client.post(
            "/api/identification/identify",
            files={"file": ("huge.jpg", oversized, "image/jpeg")},
            data={"scan_type": "pcb"},
        )
    assert resp.status_code == 413
    assert resp.json()["error"] == "image_too_large"


def test_identify_returns_415_for_unsupported_or_corrupt_image() -> None:
    app = create_app(
        settings=_settings(),
        provider=_StubProvider(VLMScanResult(summary="ok")),
    )
    with TestClient(app) as client:
        resp = client.post(
            "/api/identification/identify",
            files={"file": ("fake.txt", b"not an image", "text/plain")},
            data={"scan_type": "pcb"},
        )
    assert resp.status_code == 415
    assert resp.json()["error"] == "unsupported_image"


def test_identify_returns_422_for_empty_file_bad_scan_type_or_missing_file() -> None:
    app = create_app(
        settings=_settings(),
        provider=_StubProvider(VLMScanResult(summary="ok")),
    )
    with TestClient(app) as client:
        empty_resp = client.post(
            "/api/identification/identify",
            files={"file": ("empty.jpg", b"", "image/jpeg")},
            data={"scan_type": "pcb"},
        )
        assert empty_resp.status_code == 422
        assert empty_resp.json()["error"] == "validation_error"

        bad_type_resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
            data={"scan_type": "invalid"},
        )
        assert bad_type_resp.status_code == 422
        assert bad_type_resp.json()["error"] == "validation_error"

        missing_file_resp = client.post(
            "/api/identification/identify",
            data={"scan_type": "pcb"},
        )
        assert missing_file_resp.status_code == 422
        assert missing_file_resp.json()["error"] == "validation_error"


def test_identify_maps_busy_timeout_and_upstream_errors() -> None:
    busy_app = create_app(
        settings=_settings(vlm_queue_timeout_seconds=15.0),
        provider=_StubProvider(VLMBusyError("Model AI jest zajęty.")),
    )
    with TestClient(busy_app) as client:
        busy_resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
        )
    assert busy_resp.status_code == 503
    assert busy_resp.json()["error"] == "ai_busy"
    assert int(busy_resp.headers["Retry-After"]) == 15

    timeout_app = create_app(
        settings=_settings(),
        provider=_StubProvider(VLMTimeoutError("timeout")),
    )
    with TestClient(timeout_app) as client:
        timeout_resp = client.post(
            "/api/identification/identify",
            files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
        )
    assert timeout_resp.status_code == 504
    assert timeout_resp.json()["error"] == "ai_timeout"

    for exc in (
        VLMProviderError("HTTP 500 secret_api_key_leak"),
        VLMResponseParseError("bad json"),
    ):
        err_app = create_app(settings=_settings(), provider=_StubProvider(exc))
        with TestClient(err_app) as client:
            err_resp = client.post(
                "/api/identification/identify",
                files={"file": ("board.jpg", _sample_jpeg(), "image/jpeg")},
            )
        assert err_resp.status_code == 502
        assert err_resp.json()["error"] == "ai_upstream_error"
        assert "secret_api_key_leak" not in err_resp.json()["message"]


def test_openapi_schema_exposes_identification_endpoints_and_health() -> None:
    app = create_app(
        settings=_settings(identification_enabled=False),
        provider=_StubProvider(VLMScanResult(summary="ok")),
    )
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        schema = client.get("/openapi.json").json()
        assert "/api/identification/status" in schema["paths"]
        assert "/api/identification/identify" in schema["paths"]
