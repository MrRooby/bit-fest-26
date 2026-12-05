"""Schematy Pydantic v2 dla warstwy AI modułu identyfikacji."""

import math
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError, field_validator

ScanType = Literal["pcb", "device"]


def _clean_optional_str(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


class BBox(BaseModel):
    """Znormalizowane współrzędne ramki [0.0..1.0] względem wymiarów zdjęcia."""

    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    w: float = Field(ge=0.0, le=1.0)
    h: float = Field(ge=0.0, le=1.0)

    @field_validator("x", "y", "w", "h", mode="before")
    @classmethod
    def _clamp_minor_overflow(cls, value: Any) -> float:
        try:
            num = float(value)
        except (TypeError, ValueError) as exc:
            raise ValueError("Współrzędna bbox musi być liczbą.") from exc
        if not math.isfinite(num):
            raise ValueError("Współrzędna bbox musi być skończona.")
        # Modele VLM potrafią minimalnie przekroczyć [0, 1] przy krawędziach obrazu.
        if num < -0.05 or num > 1.05:
            raise ValueError(f"Współrzędna bbox poza dopuszczalnym zakresem: {num}")
        return min(1.0, max(0.0, num))


class VLMDetectionItem(BaseModel):
    """Pojedynczy komponent lub podzespół wykryty na zdjęciu."""

    component_type: str = Field(min_length=1)
    name: str = Field(min_length=1)
    manufacturer: str | None = None
    mpn: str | None = None
    package_type: str | None = None
    ocr_marking: str | None = None
    function_description: str = Field(min_length=1)
    reusability_note: str | None = None
    confidence: float = Field(ge=0.0, le=1.0)
    bbox: BBox | None = None

    # Pola wzbogacane deterministycznie po stronie backendu (nie przez VLM).
    datasheet_url: str | None = None
    smd_lookup_url: str | None = None

    @field_validator(
        "manufacturer",
        "mpn",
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
        return min(1.0, max(0.0, num))

    @field_validator("bbox", mode="before")
    @classmethod
    def _safe_parse_bbox(cls, value: Any) -> BBox | None:
        if value is None:
            return None
        if isinstance(value, BBox):
            return value
        if not isinstance(value, dict):
            return None
        try:
            return BBox.model_validate(value)
        except (ValidationError, TypeError, ValueError):
            return None


class VLMScanResult(BaseModel):
    """Ustrukturyzowany wynik analizy jednego zdjęcia z modelu VLM."""

    summary: str = Field(min_length=1)
    detected_device_name: str | None = None
    detections: list[VLMDetectionItem] = Field(default_factory=list)

    @field_validator("detected_device_name", mode="before")
    @classmethod
    def _normalize_device_name(cls, value: Any) -> str | None:
        return _clean_optional_str(value)
