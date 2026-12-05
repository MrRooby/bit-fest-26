"""Testy warstwy serwisowej modułu identyfikacji."""

from io import BytesIO

import pytest
from PIL import Image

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
                category="regulator napięcia",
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
                trust_points=60,
            ),
            ComponentMatch(
                id=102,
                part_number="LM358",
                name="LM358",
                manufacturer_doc_url=None,
                alldatasheet_url="https://www.alldatasheet.com/datasheet-pdf/pdf/102/ST/LM358.html",
                trust_points=1,
            ),
        ],
        devices=[
            DeviceMatch(
                id=7,
                manufacturer="TP-Link",
                model="TL-WR740N",
                manufacturer_doc_url="https://www.tp-link.com/support/tl-wr740n",
                trust_points=15,
                known_components=[
                    KnownDeviceComponent(
                        component_id=101,
                        part_number="LM7805",
                        name="Stabilizator 5V",
                        quantity=1,
                        trust_points=60,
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
    assert len(response.device.known_components) == 1

    # Priorytet dokumentacji: manufacturer > alldatasheet > alldatasheet_search > None.
    d0, d1, d2, d3 = response.detections
    assert d0.matched_component_id == 101
    assert d0.trust_points == 60
    assert d0.trust_rank == "trusted"
    assert d0.doc_source == "manufacturer"
    assert d0.doc_url == "https://www.ti.com/lit/ds/symlink/lm7805.pdf"

    assert d1.matched_component_id == 102
    assert d1.trust_points == 1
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
