"""Testy warstwy serwisowej modułu identyfikacji."""

import asyncio
from io import BytesIO

import pytest
from PIL import Image

from app.modules.identification.ai.base import VLMTimeoutError
from app.modules.identification.ai.prompts import PROMPT_VERSION
from app.modules.identification.catalog import (
    ComponentMatch,
    DeviceMatch,
    InMemoryCatalogLookup,
    KnownDeviceComponent,
)
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.schemas import ScanType, VLMDetectionItem, VLMScanResult
from app.modules.identification.service import (
    IdentificationDisabledError,
    IdentificationService,
    _sanitize_http_url,
)


def _settings(**overrides) -> IdentificationSettings:
    base = IdentificationSettings(_env_file=None, identification_enabled=True)
    return base.model_copy(update=overrides)


def _jpeg_with_exif(secret_tag: str = "GPS_SECRET_52N") -> bytes:
    img = Image.new("RGB", (2000, 1000), color=(40, 80, 120))
    exif = img.getexif()
    exif[270] = secret_tag
    buf = BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())
    return buf.getvalue()


class _FakeProvider:
    def __init__(self, result: VLMScanResult) -> None:
        self.result = result
        self.received_bytes: list[bytes] = []
        self.received_scan_types: list[ScanType] = []

    async def analyze_image(self, image_bytes: bytes, scan_type: ScanType) -> VLMScanResult:
        self.received_bytes.append(image_bytes)
        self.received_scan_types.append(scan_type)
        return self.result

    async def aclose(self) -> None:
        return None


async def test_service_raises_when_module_disabled() -> None:
    provider = _FakeProvider(VLMScanResult(summary="Nie powinno się wykonać"))
    service = IdentificationService(_settings(identification_enabled=False), provider)

    with pytest.raises(IdentificationDisabledError):
        await service.identify(_jpeg_with_exif(), "pcb")
    assert provider.received_bytes == []


async def test_service_strips_exif_and_enriches_docs_and_catalog_matches() -> None:
    vlm_result = VLMScanResult(
        summary="Płytka z trzema układami.",
        device_manufacturer="TP-Link",
        device_model="WR740N",
        detections=[
            VLMDetectionItem(
                category="zasilanie",
                name="Stabilizator 5V",
                manufacturer="TI",
                part_number="LM7805",
                function_description="Stabilizuje 5V.",
                confidence=0.95,
                alldatasheet_search_url="https://www.alldatasheet.com/view.jsp?Searchword=LM7805",
            ),
            VLMDetectionItem(
                category="układ scalony",
                name="Wzmacniacz",
                part_number="LM358",
                function_description="Wzmacniacz operacyjny.",
                confidence=0.9,
                alldatasheet_search_url="https://www.alldatasheet.com/view.jsp?Searchword=LM358",
            ),
            VLMDetectionItem(
                category="tranzystor",
                name="Tranzystor SMD",
                part_number="NE555",
                function_description="Timer.",
                confidence=0.8,
                alldatasheet_search_url="https://www.alldatasheet.com/view.jsp?Searchword=NE555",
            ),
            VLMDetectionItem(
                category="tranzystor",
                name="Nieznany SMD",
                part_number=None,
                ocr_marking="J3Y",
                function_description="Tranzystor NPN.",
                confidence=0.6,
                smd_lookup_url="https://www.smdcode.net/en/smd-code/J3Y",
            ),
        ],
    )
    catalog = InMemoryCatalogLookup(
        components=[
            ComponentMatch(
                id=101,
                part_number="LM7805",
                name="LM7805",
                manufacturer_doc_url="https://www.ti.com/lit/ds/symlink/lm7805.pdf",
                alldatasheet_url="https://www.alldatasheet.com/datasheet-pdf/pdf/101/TI/LM7805.html",
                trust_points=120,
            ),
            ComponentMatch(
                id=102,
                part_number="LM358",
                name="LM358",
                manufacturer_doc_url=None,
                alldatasheet_url="https://www.alldatasheet.com/datasheet-pdf/pdf/102/ST/LM358.html",
                trust_points=5,
            ),
        ],
        devices=[
            DeviceMatch(
                id=7,
                manufacturer="TP-Link",
                model="TL-WR740N",
                manufacturer_doc_url="https://www.tp-link.com/support/tl-wr740n",
                trust_points=110,
                known_components=[
                    KnownDeviceComponent(
                        component_id=101,
                        part_number="LM7805",
                        name="Stabilizator 5V",
                        quantity=1,
                        trust_points=120,
                    )
                ],
            )
        ],
        trade_names={"WR740N": 7},
    )

    provider = _FakeProvider(vlm_result)
    service = IdentificationService(_settings(identification_max_image_px=1280), provider, catalog)

    response = await service.identify(_jpeg_with_exif("PRIVATE_GPS_TAG"), "pcb")

    # EXIF został usunięty przed wysłaniem do providera i obraz został przeskalowany.
    assert len(provider.received_bytes) == 1
    assert b"PRIVATE_GPS_TAG" not in provider.received_bytes[0]
    with Image.open(BytesIO(provider.received_bytes[0])) as sent:
        assert sent.size == (1280, 640)
        assert len(sent.getexif()) == 0

    assert response.prompt_version == PROMPT_VERSION
    assert response.model == "qwen3-vl:4b-instruct"
    assert response.scan_type == "pcb"

    # Urządzenie dopasowane przez device_trade_names z dołączonymi known_components.
    assert response.device.matched_device_id == 7
    assert response.device.manufacturer == "TP-Link"
    assert response.device.model == "TL-WR740N"
    assert response.device.trust_points == 110
    assert response.device.trust_rank == "verified"
    assert len(response.device.known_components) == 1

    # Priorytet dokumentacji: manufacturer > alldatasheet > alldatasheet_search > None.
    d0, d1, d2, d3 = response.detections
    assert d0.matched_component_id == 101
    assert d0.trust_points == 120
    assert d0.trust_rank == "verified"
    assert d0.doc_source == "manufacturer"
    assert d0.doc_url == "https://www.ti.com/lit/ds/symlink/lm7805.pdf"

    assert d1.matched_component_id == 102
    assert d1.trust_points == 5
    assert d1.trust_rank == "new"
    assert d1.doc_source == "alldatasheet"
    assert d1.doc_url == "https://www.alldatasheet.com/datasheet-pdf/pdf/102/ST/LM358.html"

    assert d2.matched_component_id is None
    assert d2.doc_source == "alldatasheet_search"
    assert d2.doc_url == "https://www.alldatasheet.com/view.jsp?Searchword=NE555"

    assert d3.matched_component_id is None
    assert d3.doc_source is None
    assert d3.doc_url is None
    assert d3.smd_lookup_url == "https://www.smdcode.net/en/smd-code/J3Y"


@pytest.mark.parametrize(
    ("raw_url", "expected"),
    [
        ("https://example.com/ds.pdf", "https://example.com/ds.pdf"),
        ("  http://example.com/a  ", "http://example.com/a"),
        ("javascript:alert(1)", None),
        ("data:text/html,<script>", None),
        ("ftp://example.com/file", None),
        ("https://example.com/\nLocation: evil", None),
        ("https://example.com/\x00test", None),
        ("/relative/path", None),
        (None, None),
    ],
)
def test_sanitize_http_url_allows_only_safe_http_https(
    raw_url: str | None, expected: str | None
) -> None:
    assert _sanitize_http_url(raw_url) == expected


async def test_service_sanitizes_unsafe_catalog_urls_and_uses_model_used() -> None:
    vlm_result = VLMScanResult(
        summary="Płytka testowa.",
        device_manufacturer="Vendor",
        device_model="ModelX",
        model_used="google/gemma-4-31b-it:free",
        detections=[
            VLMDetectionItem(
                category="układ scalony",
                name="Układ 1",
                part_number="CHIP1",
                function_description="Opis.",
                confidence=0.9,
                alldatasheet_search_url="https://www.alldatasheet.com/view.jsp?Searchword=CHIP1",
            ),
            VLMDetectionItem(
                category="układ scalony",
                name="Układ 2",
                part_number="CHIP2",
                function_description="Opis.",
                confidence=0.9,
                alldatasheet_search_url="https://www.alldatasheet.com/view.jsp?Searchword=CHIP2",
            ),
        ],
    )
    catalog = InMemoryCatalogLookup(
        components=[
            ComponentMatch(
                id=1,
                part_number="CHIP1",
                name="Chip 1",
                manufacturer_doc_url="javascript:alert(1)",
                alldatasheet_url="https://www.alldatasheet.com/chip1.html",
            ),
            ComponentMatch(
                id=2,
                part_number="CHIP2",
                name="Chip 2",
                manufacturer_doc_url="ftp://files.example/chip2.pdf",
                alldatasheet_url="javascript:evil()",
            ),
        ],
        devices=[
            DeviceMatch(
                id=10,
                manufacturer="Vendor",
                model="ModelX",
                manufacturer_doc_url="javascript:alert(document.cookie)",
            )
        ],
    )
    service = IdentificationService(_settings(), _FakeProvider(vlm_result), catalog)
    response = await service.identify(_jpeg_with_exif(), "pcb")

    assert response.model == "google/gemma-4-31b-it:free"
    assert response.device.manufacturer_doc_url is None
    assert response.detections[0].doc_source == "alldatasheet"
    assert response.detections[0].doc_url == "https://www.alldatasheet.com/chip1.html"
    assert response.detections[1].doc_source == "alldatasheet_search"
    assert (
        response.detections[1].doc_url
        == "https://www.alldatasheet.com/view.jsp?Searchword=CHIP2"
    )


async def test_service_enforces_total_timeout_around_provider() -> None:
    class _SlowProvider:
        async def analyze_image(
            self, image_bytes: bytes, scan_type: ScanType
        ) -> VLMScanResult:
            await asyncio.sleep(0.2)
            return VLMScanResult(summary="Spóźnione")

        async def aclose(self) -> None:
            return None

    service = IdentificationService(
        _settings(vlm_total_timeout_seconds=0.03),
        _SlowProvider(),
    )
    with pytest.raises(VLMTimeoutError, match="łączny limit czasu"):
        await service.identify(_jpeg_with_exif(), "pcb")


async def test_service_parallelizes_unique_component_lookups_and_short_circuits_db_error() -> None:
    class _ParallelCatalog:
        def __init__(self, *, fail: bool = False) -> None:
            self.fail = fail
            self.component_calls: list[tuple[str, str | None]] = []
            self.device_calls = 0
            self.active = 0
            self.max_active = 0

        async def find_component(
            self, part_number: str, manufacturer: str | None = None
        ) -> ComponentMatch | None:
            self.component_calls.append((part_number, manufacturer))
            self.active += 1
            self.max_active = max(self.max_active, self.active)
            try:
                await asyncio.sleep(0.02)
                if self.fail:
                    raise OSError("DB connection lost")
                return ComponentMatch(id=1, part_number=part_number, name=part_number)
            finally:
                self.active -= 1

        async def find_device(
            self, manufacturer: str | None, model: str | None
        ) -> DeviceMatch | None:
            self.device_calls += 1
            return None

    vlm_result = VLMScanResult(
        summary="Kilka układów.",
        device_manufacturer="Acme",
        device_model="X1",
        detections=[
            VLMDetectionItem(
                category="układ scalony",
                name="U1",
                part_number="LM7805",
                manufacturer="TI",
                function_description="Regulator.",
                confidence=0.9,
            ),
            VLMDetectionItem(
                category="układ scalony",
                name="U2 (duplikat)",
                part_number="LM7805",
                manufacturer="TI",
                function_description="Regulator.",
                confidence=0.85,
            ),
            VLMDetectionItem(
                category="układ scalony",
                name="U3",
                part_number="NE555",
                manufacturer="ST",
                function_description="Timer.",
                confidence=0.8,
            ),
        ],
    )

    ok_catalog = _ParallelCatalog(fail=False)
    ok_service = IdentificationService(_settings(), _FakeProvider(vlm_result), ok_catalog)
    ok_resp = await ok_service.identify(_jpeg_with_exif(), "pcb")
    assert ok_catalog.component_calls == [("LM7805", "TI"), ("NE555", "ST")]
    assert ok_catalog.max_active == 2
    assert ok_catalog.device_calls == 1
    assert ok_resp.detections[0].matched_component_id == 1
    assert ok_resp.detections[1].matched_component_id == 1

    broken_catalog = _ParallelCatalog(fail=True)
    broken_service = IdentificationService(
        _settings(), _FakeProvider(vlm_result), broken_catalog
    )
    broken_resp = await broken_service.identify(_jpeg_with_exif(), "pcb")
    assert broken_resp.detections[0].matched_component_id is None
    assert broken_catalog.device_calls == 0
