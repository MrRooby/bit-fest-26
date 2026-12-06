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


async def test_service_verification_statuses_bom_reconciliation_and_dedup() -> None:
    vlm_result = VLMScanResult(
        summary="Płytka Arduino Uno.",
        device_manufacturer="Arduino",
        device_model="Uno",
        detections=[
            # 1. Duplikat o niższej pewności — powinien zostać odfiltrowany.
            VLMDetectionItem(
                category="mikrokontroler",
                name="MCU niższa pewność",
                part_number="ATMEGA328P-PU",
                ocr_marking="ATMEGA328P-PU",
                function_description="MCU.",
                confidence=0.70,
                bbox={"x": 0.1, "y": 0.1, "w": 0.2, "h": 0.2},
            ),
            # 2. Potwierdzenie po białej liście sufiksów (-PU -> ATmega328P).
            VLMDetectionItem(
                category="mikrokontroler",
                name="Mikrokontroler AVR",
                part_number="ATMEGA328P-PU",
                ocr_marking="ATMEGA328P-PU",
                function_description="Główny mikrokontroler.",
                confidence=0.95,
                bbox={"x": 0.1, "y": 0.1, "w": 0.2, "h": 0.2},
            ),
            # 3. Dopasowanie krótkiego ocr_marking "16U2" do BOM-u urządzenia -> confirmed.
            VLMDetectionItem(
                category="interfejs",
                name="Konwerter USB",
                part_number=None,
                ocr_marking="16U2",
                function_description="Interfejs USB-UART.",
                confidence=0.85,
                bbox={"x": 0.4, "y": 0.1, "w": 0.1, "h": 0.1},
            ),
            # 4. Nieczytelny regulator z bbox i kategorią "zasilanie" -> candidate z BOM-u.
            VLMDetectionItem(
                category="regulator napięcia",
                name="Regulator 5V",
                part_number=None,
                ocr_marking=None,
                function_description="Stabilizuje napięcie.",
                confidence=0.80,
                bbox={"x": 0.6, "y": 0.2, "w": 0.1, "h": 0.1},
            ),
            # 5. Element z bbox bez trafienia -> visual_only.
            VLMDetectionItem(
                category="złącze",
                name="Port USB-B",
                part_number=None,
                ocr_marking=None,
                function_description="Gniazdo USB.",
                confidence=0.90,
                bbox={"x": 0.0, "y": 0.5, "w": 0.1, "h": 0.2},
            ),
            # 6. Element bez bbox i bez OCR -> generic.
            VLMDetectionItem(
                category="kondensator",
                name="Kondensator odsprzęgający",
                part_number=None,
                ocr_marking=None,
                function_description="Filtruje zasilanie.",
                confidence=0.50,
                bbox=None,
            ),
            # 7. Duplikat wizualny po (category, name) i IoU >= 0.75.
            VLMDetectionItem(
                category="złącze",
                name="Port USB-B",
                part_number=None,
                ocr_marking=None,
                function_description="Gniazdo USB.",
                confidence=0.60,
                bbox={"x": 0.0, "y": 0.5, "w": 0.1, "h": 0.2},
            ),
        ],
    )

    catalog = InMemoryCatalogLookup(
        components=[
            ComponentMatch(id=1, part_number="ATmega328P", name="ATmega328P", trust_points=100),
            ComponentMatch(id=2, part_number="ATmega16U2", name="ATmega16U2", trust_points=50),
            ComponentMatch(id=3, part_number="NCP1117ST50T3G", name="NCP1117", category="zasilanie"),
        ],
        devices=[
            DeviceMatch(
                id=10,
                manufacturer="Arduino",
                model="UNO R3",
                known_components=[
                    KnownDeviceComponent(
                        component_id=1, part_number="ATmega328P", name="ATmega328P", category="mikrokontroler"
                    ),
                    KnownDeviceComponent(
                        component_id=2, part_number="ATmega16U2", name="ATmega16U2", category="interfejs"
                    ),
                    KnownDeviceComponent(
                        component_id=3, part_number="NCP1117ST50T3G", name="NCP1117", category="zasilanie"
                    ),
                    KnownDeviceComponent(
                        component_id=4, part_number="LMV358", name="LMV358", category="wzmacniacz"
                    ),
                ],
            )
        ],
    )

    service = IdentificationService(_settings(), _FakeProvider(vlm_result), catalog)
    response = await service.identify(_jpeg_with_exif(), "pcb")

    assert response.device.matched_device_id == 10
    assert response.device.model == "UNO R3"
    # ATmega328P i ATmega16U2 zostały potwierdzone, więc w expected_components zostają NCP1117 i LMV358.
    assert [kc.part_number for kc in response.device.expected_components] == [
        "NCP1117ST50T3G",
        "LMV358",
    ]

    assert len(response.detections) == 5
    d_mcu, d_usb, d_reg, d_port, d_cap = response.detections

    assert d_mcu.verification == "confirmed"
    assert d_mcu.matched_component_id == 1
    assert d_mcu.confidence == 0.95

    assert d_usb.verification == "confirmed"
    assert d_usb.matched_component_id == 2
    assert d_usb.part_number == "ATmega16U2"

    assert d_reg.verification == "candidate"
    assert d_reg.category == "zasilanie"
    assert [c.part_number for c in d_reg.candidates] == ["NCP1117ST50T3G"]
    assert d_reg.candidates[0].match_reason == "device_bom_category"

    assert d_port.verification == "visual_only"
    assert d_cap.verification == "generic"


async def test_service_reverse_bom_identifies_device_from_pcb_chips() -> None:
    vlm_result = VLMScanResult(
        summary="Płytka lutownicy.",
        device_manufacturer=None,
        device_model=None,
        detections=[
            VLMDetectionItem(
                category="mikrokontroler",
                name="MCU RISC-V",
                part_number="GD32VF103TBU6",
                ocr_marking="GD32VF103TBU6",
                function_description="Sterownik.",
                confidence=0.92,
                bbox={"x": 0.2, "y": 0.2, "w": 0.2, "h": 0.2},
            ),
            VLMDetectionItem(
                category="interfejs",
                name="Kontroler USB-PD",
                part_number="FUSB302B",
                ocr_marking="FUSB302B",
                function_description="Negocjuje zasilanie USB-C.",
                confidence=0.88,
                bbox={"x": 0.5, "y": 0.2, "w": 0.1, "h": 0.1},
            ),
        ],
    )
    catalog = InMemoryCatalogLookup(
        components=[
            ComponentMatch(id=11, part_number="GD32VF103TBU6", name="GD32VF103TBU6"),
            ComponentMatch(id=12, part_number="FUSB302B", name="FUSB302B"),
        ],
        devices=[
            DeviceMatch(
                id=77,
                manufacturer="PINE64",
                model="Pinecil V1",
                known_components=[
                    KnownDeviceComponent(component_id=11, part_number="GD32VF103TBU6", name="GD32"),
                    KnownDeviceComponent(component_id=12, part_number="FUSB302B", name="FUSB302B"),
                    KnownDeviceComponent(component_id=13, part_number="TMP36", name="Czujnik temp."),
                ],
            )
        ],
    )

    service = IdentificationService(_settings(), _FakeProvider(vlm_result), catalog)
    response = await service.identify(_jpeg_with_exif(), "pcb")

    assert response.device.matched_device_id == 77
    assert response.device.manufacturer == "PINE64"
    assert response.device.model == "Pinecil V1"
    assert [kc.part_number for kc in response.device.expected_components] == ["TMP36"]


async def test_service_second_pass_crop_ocr_enriches_unreadable_ic() -> None:
    class _CropRefiningProvider:
        def __init__(self) -> None:
            self.crop_calls = 0

        async def analyze_image(
            self, image_bytes: bytes, scan_type: ScanType
        ) -> VLMScanResult:
            return VLMScanResult(
                summary="Płytka z układem.",
                detections=[
                    VLMDetectionItem(
                        category="mikrokontroler",
                        name="Układ scalony",
                        part_number=None,
                        ocr_marking=None,
                        function_description="Steruje układem.",
                        confidence=0.65,
                        bbox={"x": 0.2, "y": 0.2, "w": 0.2, "h": 0.2},
                    )
                ],
            )

        async def refine_crop_ocr(self, crop_bytes: bytes) -> dict | None:
            self.crop_calls += 1
            return {
                "ocr_marking": "ATMEGA328P-PU",
                "part_number": "ATMEGA328P-PU",
                "manufacturer": "Microchip",
            }

        async def aclose(self) -> None:
            return None

    catalog = InMemoryCatalogLookup(
        components=[ComponentMatch(id=1, part_number="ATmega328P", name="ATmega328P")]
    )
    provider = _CropRefiningProvider()
    service = IdentificationService(
        _settings(vlm_enable_crop_ocr=True, vlm_crop_ocr_max_regions=2),
        provider,
        catalog,
    )

    response = await service.identify(_jpeg_with_exif(), "pcb")
    assert provider.crop_calls == 1
    det = response.detections[0]
    assert det.part_number == "ATMEGA328P-PU"
    assert det.verification == "confirmed"
    assert det.matched_component_id == 1


async def test_service_closed_device_category_fallback_fills_expected_components() -> None:
    vlm_result = VLMScanResult(
        summary="Czarny router bezprzewodowy bez widocznych oznaczeń modelu.",
        device_manufacturer=None,
        device_model=None,
        detections=[],
    )
    catalog = InMemoryCatalogLookup(
        devices=[
            DeviceMatch(
                id=5,
                manufacturer="TP-Link",
                model="Archer C7 v2",
                category="router",
                known_components=[
                    KnownDeviceComponent(
                        component_id=50, part_number="QCA9558", name="SoC Wi-Fi"
                    )
                ],
            )
        ]
    )
    service = IdentificationService(_settings(), _FakeProvider(vlm_result), catalog)
    response = await service.identify(_jpeg_with_exif(), "device")

    assert response.device.matched_device_id is None
    assert [kc.part_number for kc in response.device.expected_components] == ["QCA9558"]


async def test_service_drops_degenerate_arithmetic_bbox_loops_but_keeps_distinct_ics() -> None:
    detections = [
        VLMDetectionItem(
            category="układ scalony",
            name="Optoizolator",
            part_number="PC911",
            ocr_marking="PC911",
            function_description="Izolacja.",
            confidence=0.95,
            bbox={"x": 0.28, "y": 0.61, "w": 0.08, "h": 0.06},
        ),
        *[
            VLMDetectionItem(
                category="złącze",
                name=f"Złącze {i}",
                part_number=None,
                function_description="Złącze.",
                confidence=0.90,
                bbox={"x": 0.457, "y": 0.458 + i * 0.09, "w": 0.056, "h": 0.070},
            )
            for i in range(5)
        ],
    ]
    vlm_result = VLMScanResult(summary="Płytka.", detections=detections)
    service = IdentificationService(_settings(), _FakeProvider(vlm_result))
    response = await service.identify(_jpeg_with_exif(), "pcb")

    # Zostaje 1 układ scalony + co najwyżej 2 pierwsze złącza z pętli arytmetycznej.
    assert [d.name for d in response.detections] == ["Optoizolator", "Złącze 0", "Złącze 1"]
