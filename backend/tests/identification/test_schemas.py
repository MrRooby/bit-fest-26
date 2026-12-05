"""Testy normalizacji wyjścia modelu (ramki bbox, pola tekstowe)."""

import pytest

from app.modules.identification.schemas import BBox, VLMDetectionItem, VLMScanResult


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
        "C101",
        "R101",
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


@pytest.mark.parametrize("valid", ["LM7805", "ATMEGA328P-PU", "2068BD", "M7"])
def test_detection_keeps_valid_part_numbers(valid: str) -> None:
    det = _detection(part_number=valid)
    assert det.part_number == valid
