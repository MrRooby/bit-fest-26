"""Schematy Pydantic v2 dla warstwy AI i kontraktu HTTP modułu identyfikacji."""

import math
from collections.abc import Sequence
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError, field_validator

from app.core.trust import TrustRank
from app.modules.identification.catalog import KnownDeviceComponent

ScanType = Literal["pcb", "device"]
DocSource = Literal["manufacturer", "alldatasheet", "alldatasheet_search"]
ProviderType = Literal["local", "cloud"]

# Tolerancja na minimalne wyjście poza zakres przy krawędziach zdjęcia.
_BBOX_TOLERANCE = 0.05
# Część modeli (np. rodzina Qwen3-VL, Gemini) natywnie podaje współrzędne w skali 0..1000.
_BBOX_ALT_SCALE = 1000.0
_NULL_PLACEHOLDERS = frozenset({"null", "none", "n/a", "brak", "nieznany", "unknown"})


def _clean_optional_str(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.casefold() in _NULL_PLACEHOLDERS:
        return None
    return text


def _to_finite_float(value: Any) -> float:
    if isinstance(value, bool):
        raise ValueError("Współrzędna bbox musi być liczbą.")
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError("Współrzędna bbox musi być liczbą.") from exc
    if not math.isfinite(num):
        raise ValueError("Współrzędna bbox musi być skończona.")
    return num


def _clamp01(num: float) -> float:
    return min(1.0, max(0.0, num))


class BBox(BaseModel):
    """Znormalizowane współrzędne ramki [0.0..1.0] względem wymiarów zdjęcia.

    x, y to lewy górny róg, w i h to szerokość i wysokość.
    """

    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    w: float = Field(ge=0.0, le=1.0)
    h: float = Field(ge=0.0, le=1.0)

    @classmethod
    def from_model_output(cls, value: Any) -> "BBox | None":
        """Buduje ramkę z wyjścia modelu albo zwraca None, gdy danych nie da się użyć.

        Obsługuje dwa kształty i dwie skale:
        - słownik {"x", "y", "w", "h"} albo lista [x1, y1, x2, y2] (lewy górny i prawy dolny róg),
        - skala 0..1 albo 0..1000 (wykrywana po największej wartości).
        """
        try:
            if isinstance(value, dict):
                x, y, w, h = (_to_finite_float(value[key]) for key in ("x", "y", "w", "h"))
            elif isinstance(value, Sequence) and not isinstance(value, str) and len(value) == 4:
                x1, y1, x2, y2 = (_to_finite_float(item) for item in value)
                x, y, w, h = x1, y1, x2 - x1, y2 - y1
            else:
                return None
        except (KeyError, ValueError):
            return None

        values = (x, y, w, h)
        biggest = max(abs(v) for v in values)
        if biggest > 1.0 + _BBOX_TOLERANCE:
            if biggest > _BBOX_ALT_SCALE * (1.0 + _BBOX_TOLERANCE):
                return None
            x, y, w, h = (v / _BBOX_ALT_SCALE for v in values)

        if min(x, y) < -_BBOX_TOLERANCE or w <= 0.0 or h <= 0.0:
            return None

        x, y = _clamp01(x), _clamp01(y)
        w = min(_clamp01(w), 1.0 - x)
        h = min(_clamp01(h), 1.0 - y)
        if w <= 0.0 or h <= 0.0:
            return None
        return cls(x=x, y=y, w=w, h=h)


class VLMDetectionItem(BaseModel):
    """Pojedynczy komponent lub podzespół wykryty na zdjęciu.

    Nazwy pól odpowiadają kolumnom tabeli `components` z `DB.md`
    (`part_number`, `category`, `manufacturer`, `name`).
    """

    category: str = Field(min_length=1)
    name: str = Field(min_length=1)
    manufacturer: str | None = None
    part_number: str | None = None
    package_type: str | None = None
    ocr_marking: str | None = None
    function_description: str = Field(min_length=1)
    reusability_note: str | None = None
    confidence: float = Field(ge=0.0, le=1.0)
    bbox: BBox | None = None

    # Pola wzbogacane deterministycznie po stronie backendu (nigdy przez VLM).
    alldatasheet_search_url: str | None = None
    smd_lookup_url: str | None = None

    @field_validator(
        "manufacturer",
        "part_number",
        "package_type",
        "ocr_marking",
        "reusability_note",
        mode="before",
    )
    @classmethod
    def _normalize_optional_strings(cls, value: Any) -> str | None:
        return _clean_optional_str(value)

    @field_validator("confidence", mode="before")
    @classmethod
    def _clamp_confidence(cls, value: Any) -> float:
        try:
            num = float(value)
        except (TypeError, ValueError) as exc:
            raise ValueError("Confidence musi być liczbą.") from exc
        if not math.isfinite(num):
            raise ValueError("Confidence musi być skończone.")
        return _clamp01(num)

    @field_validator("bbox", mode="before")
    @classmethod
    def _safe_parse_bbox(cls, value: Any) -> BBox | None:
        if value is None or isinstance(value, BBox):
            return value
        try:
            return BBox.from_model_output(value)
        except ValidationError:
            return None


class VLMScanResult(BaseModel):
    """Ustrukturyzowany wynik analizy jednego zdjęcia z modelu VLM.

    `device_manufacturer` i `device_model` odpowiadają kolumnom tabeli `devices`.
    """

    summary: str = Field(min_length=1)
    device_manufacturer: str | None = None
    device_model: str | None = None
    detections: list[VLMDetectionItem] = Field(default_factory=list)
    model_used: str | None = None

    @field_validator("device_manufacturer", "device_model", mode="before")
    @classmethod
    def _normalize_device_fields(cls, value: Any) -> str | None:
        return _clean_optional_str(value)


class IdentificationStatusResponse(BaseModel):
    """Status modułu identyfikacji VLM zwracany przez `GET /api/identification/status`."""

    enabled: bool
    scan_types: list[ScanType] = Field(default_factory=lambda: ["pcb", "device"])
    max_image_mb: int = Field(ge=1)
    provider_type: ProviderType = "local"


class IdentifiedDevice(BaseModel):
    """Rozpoznane urządzenie wraz z opcjonalnym dopasowaniem w tabeli `devices`."""

    manufacturer: str | None = None
    model: str | None = None
    matched_device_id: int | None = None
    manufacturer_doc_url: str | None = None
    trust_points: int | None = None
    trust_rank: TrustRank | None = None
    known_components: list[KnownDeviceComponent] = Field(default_factory=list)


class IdentifiedDetection(BaseModel):
    """Wykryty komponent wzbogacony o dopasowanie w katalogu i priorytetową dokumentację."""

    category: str
    name: str
    manufacturer: str | None = None
    part_number: str | None = None
    package_type: str | None = None
    ocr_marking: str | None = None
    function_description: str
    reusability_note: str | None = None
    confidence: float = Field(ge=0.0, le=1.0)
    bbox: BBox | None = None

    matched_component_id: int | None = None
    trust_points: int | None = None
    trust_rank: TrustRank | None = None
    doc_url: str | None = None
    doc_source: DocSource | None = None
    smd_lookup_url: str | None = None


class IdentificationResponse(BaseModel):
    """Odpowiedź `POST /api/identification/identify`."""

    summary: str
    scan_type: ScanType
    prompt_version: str
    model: str
    device: IdentifiedDevice
    detections: list[IdentifiedDetection] = Field(default_factory=list)


class IdentificationErrorResponse(BaseModel):
    """Ujednolicony format błędu JSON modułu identyfikacji."""

    error: str
    message: str
