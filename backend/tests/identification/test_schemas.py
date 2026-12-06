"""Testy normalizacji wyjścia modelu (ramki bbox, pola tekstowe)."""

import pytest

from app.modules.identification.schemas import (
    SUMMARY_FALLBACK,
    BBox,
    VLMDetectionItem,
    VLMScanResult,
)


def _detection(**overrides) -> VLMDetectionItem:
    data = {
        "category": "układ scalony",
        "name": "Wzmacniacz operacyjny",
        "function_description": "Wzmacnia sygnał.",
        "confidence": 0.8,
    }
    data.update(overrides)
    return VLMDetectionItem.model_validate(data)


def test_bbox_accepts_normalized_xywh() -> None:
    bbox = BBox.from_model_output({"x": 0.1, "y": 0.2, "w": 0.3, "h": 0.4})
    assert bbox == BBox(x=0.1, y=0.2, w=0.3, h=0.4)


def test_bbox_rescales_0_1000_xywh() -> None:
    bbox = BBox.from_model_output({"x": 100, "y": 200, "w": 300, "h": 400})
    assert bbox is not None
    assert (bbox.x, bbox.y, bbox.w, bbox.h) == pytest.approx((0.1, 0.2, 0.3, 0.4))


@pytest.mark.parametrize(
    "corners",
    [[0.1, 0.2, 0.4, 0.6], [100, 200, 400, 600]],
    ids=["skala_0_1", "skala_0_1000"],
)
def test_bbox_converts_corner_list(corners: list[float]) -> None:
    bbox = BBox.from_model_output(corners)
    assert bbox is not None
    assert (bbox.x, bbox.y, bbox.w, bbox.h) == pytest.approx((0.1, 0.2, 0.3, 0.4))


def test_bbox_clamps_small_overflow_to_image_edges() -> None:
    bbox = BBox.from_model_output({"x": 0.9, "y": -0.02, "w": 0.15, "h": 0.5})
    assert bbox is not None
    assert bbox.x == pytest.approx(0.9)
    assert bbox.y == 0.0
    assert bbox.w == pytest.approx(0.1)  # przycięte do prawej krawędzi


@pytest.mark.parametrize(
    "value",
    [
        {"x": 5000, "y": 0, "w": 10, "h": 10},  # poza każdą znaną skalą
        {"x": 0.1, "y": 0.1, "w": 0.0, "h": 0.2},  # zerowa szerokość
        [0.5, 0.5, 0.2, 0.2],  # prawy dolny róg przed lewym górnym
        {"x": 0.1, "y": 0.1, "w": 0.2},  # brak klucza
        {"x": "lewo", "y": 0.1, "w": 0.2, "h": 0.2},  # nie liczba
        [0.1, 0.2, 0.3],  # za krótka lista
        "0.1, 0.2, 0.3, 0.4",
        {"x": True, "y": 0.1, "w": 0.2, "h": 0.2},
    ],
)
def test_bbox_rejects_unusable_values(value: object) -> None:
    assert BBox.from_model_output(value) is None


def test_detection_degrades_bad_bbox_to_none_instead_of_failing() -> None:
    det = _detection(bbox={"x": 5000, "y": 0, "w": 1, "h": 1})
    assert det.bbox is None


def test_detection_normalizes_empty_strings_and_clamps_confidence() -> None:
    det = _detection(part_number="  ", manufacturer="", confidence=1.7)
    assert det.part_number is None
    assert det.manufacturer is None
    assert det.confidence == 1.0


def test_scan_result_normalizes_device_fields() -> None:
    result = VLMScanResult.model_validate(
        {"summary": "Router.", "device_manufacturer": " TP-Link ", "device_model": ""}
    )
    assert result.device_manufacturer == "TP-Link"
    assert result.device_model is None
    assert result.detections == []


def test_optional_string_placeholders_normalize_to_none() -> None:
    det = _detection(
        part_number="null",
        manufacturer="None",
        package_type="N/A",
        ocr_marking="brak",
        reusability_note="unknown",
    )
    assert det.part_number is None
    assert det.manufacturer is None
    assert det.package_type is None
    assert det.ocr_marking is None
    assert det.reusability_note is None

    result = VLMScanResult.model_validate(
        {"summary": "Płytka.", "device_manufacturer": "nieznany", "device_model": "NULL"}
    )
    assert result.device_manufacturer is None
    assert result.device_model is None


@pytest.mark.parametrize(
    ("raw_category", "expected"),
    [
        ("regulator napięcia", "zasilanie"),
        ("Regulator Napięcia", "zasilanie"),
        ("przycisk", "złącze"),
        ("kwarc", "układ scalony"),
        ("nieznana kategoria XYZ", "moduł"),
    ],
)
def test_detection_maps_categories_to_closed_dictionary(
    raw_category: str, expected: str
) -> None:
    det = _detection(category=raw_category)
    assert det.category == expected


@pytest.mark.parametrize(
    "garbage",
    [
        "R101",
        "U201",
        "C12",
        "R7",
        "32.768",
        "100µF",
        "100uF 35V",
        "Intel",
        "NXP",
        "USB",
        "HDMI",
        "RX0",
        "X1",
        "X5",
        "CN1",
        "IC3",
        "3R3",
        "4R7",
    ],
)
def test_detection_filters_garbage_part_numbers(garbage: str) -> None:
    det = _detection(part_number=garbage)
    assert det.part_number is None


@pytest.mark.parametrize(
    "valid",
    [
        "LM7805",
        "ATMEGA328P-PU",
        "2068BD",
        "M7",
        # Realne oznaczenia mylone wcześniej z designatorami z laminatu lub wartościami.
        "C1815",
        "D882",
        "L293",
        "J310",
        "7805",
        "555",
        "4017",
    ],
)
def test_detection_keeps_valid_part_numbers(valid: str) -> None:
    det = _detection(part_number=valid)
    assert det.part_number == valid


@pytest.mark.parametrize("category", ["tranzystor", "zasilanie", "układ scalony"])
@pytest.mark.parametrize("marking", ["C1815", "D882", "7805", "555"])
def test_detection_keeps_numeric_and_letter_markings_for_active_parts(
    category: str, marking: str
) -> None:
    det = _detection(category=category, part_number=marking)
    assert det.part_number == marking


@pytest.mark.parametrize("category", ["rezystor", "kondensator", "cewka"])
@pytest.mark.parametrize("marking", ["C101", "L102", "101", "4700", "220"])
def test_detection_drops_designators_and_bare_numbers_for_passives(
    category: str, marking: str
) -> None:
    det = _detection(category=category, part_number=marking)
    assert det.part_number is None


@pytest.mark.parametrize("frequency", ["32.768", "16.000", "40,000"])
def test_detection_drops_crystal_frequencies_for_any_category(frequency: str) -> None:
    det = _detection(category="układ scalony", part_number=frequency)
    assert det.part_number is None


def test_detection_keeps_raw_ocr_marking_when_part_number_is_dropped() -> None:
    det = _detection(category="kondensator", ocr_marking="101", part_number="101")
    assert det.ocr_marking == "101"
    assert det.part_number is None


@pytest.mark.parametrize("summary", [None, "", "   "])
def test_scan_result_missing_summary_keeps_detections(summary: object) -> None:
    payload: dict[str, object] = {
        "detections": [
            {
                "category": "mikrokontroler",
                "name": "Mikrokontroler",
                "function_description": "Steruje płytką.",
                "confidence": 0.9,
                "part_number": "ATMEGA328P",
            }
        ]
    }
    if summary is not None:
        payload["summary"] = summary
    result = VLMScanResult.model_validate(payload)
    assert result.summary == SUMMARY_FALLBACK
    assert result.detections[0].part_number == "ATMEGA328P"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ([0.1, 0.2, 0.3, 0.5], (0.1, 0.2, 0.2, 0.3)),
        ([100, 200, 300, 500], (0.1, 0.2, 0.2, 0.3)),
        ({"x": 0.1, "y": 0.2, "w": 0.2, "h": 0.3}, (0.1, 0.2, 0.2, 0.3)),
    ],
)
def test_bbox_regression_shapes_and_scales(raw: object, expected: tuple[float, ...]) -> None:
    bbox = BBox.from_model_output(raw)
    assert bbox is not None
    assert (bbox.x, bbox.y, bbox.w, bbox.h) == pytest.approx(expected)


@pytest.mark.parametrize(
    "raw",
    [
        [1100, 200, 1280, 500],  # piksele obrazu 1280 px zamiast skali 0..1000
        [300, 200, 100, 500],  # odwrócone x1 > x2
    ],
)
def test_detection_drops_unusable_bbox_and_logs_it(
    raw: object, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level("WARNING", logger="app.modules.identification.schemas"):
        det = _detection(bbox=raw)
    assert det.bbox is None
    assert "Odrzucono bbox" in caplog.text
