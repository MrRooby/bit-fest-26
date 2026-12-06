"""Schematy Pydantic v2 dla warstwy AI i kontraktu HTTP modułu identyfikacji."""

import logging
import math
import re
from collections.abc import Sequence
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator

from app.core.trust import TrustRank
from app.modules.identification.ai.prompts import CATEGORY_HINTS
from app.modules.identification.catalog import KnownDeviceComponent

logger = logging.getLogger(__name__)

SUMMARY_FALLBACK = "Wynik analizy zdjęcia (model nie podał opisu)."

ScanType = Literal["pcb", "device"]
DocSource = Literal["manufacturer", "alldatasheet", "alldatasheet_search"]
ProviderType = Literal["local", "cloud"]
VerificationStatus = Literal["confirmed", "candidate", "visual_only", "generic"]

# Tolerancja na minimalne wyjście poza zakres przy krawędziach zdjęcia.
_BBOX_TOLERANCE = 0.05
# Część modeli (np. rodzina Qwen3-VL, Gemini) natywnie podaje współrzędne w skali 0..1000.
_BBOX_ALT_SCALE = 1000.0
_NULL_PLACEHOLDERS = frozenset({"null", "none", "n/a", "brak", "nieznany", "unknown"})

_CATEGORY_SET = frozenset(CATEGORY_HINTS)
_CATEGORY_SYNONYMS: dict[str, str] = {
    "regulator napięcia": "zasilanie",
    "regulator": "zasilanie",
    "stabilizator": "zasilanie",
    "stabilizator napięcia": "zasilanie",
    "przetwornica": "zasilanie",
    "zasilacz": "zasilanie",
    "zasilacz impulsowy": "zasilanie",
    "ldo": "zasilanie",
    "przycisk": "złącze",
    "przełącznik": "złącze",
    "switch": "złącze",
    "gniazdo": "złącze",
    "port": "złącze",
    "listwa pinowa": "złącze",
    "wtyk": "złącze",
    "kwarc": "układ scalony",
    "rezonator": "układ scalony",
    "rezonator kwarcowy": "układ scalony",
    "oscylator": "układ scalony",
    "generator zegarowy": "układ scalony",
    "układ": "układ scalony",
    "konwerter": "interfejs",
    "konwerter usb-uart": "interfejs",
    "transceiver": "interfejs",
    "dysk": "moduł",
    "akumulator": "moduł",
    "bateria": "moduł",
    "wentylator": "moduł",
    "radiator": "moduł",
    "moduł zasilania": "moduł",
    "ekran": "wyświetlacz",
    "wyświetlacz lcd": "wyświetlacz",
    "silnik krokowy": "silnik",
    "silnik dc": "silnik",
    "tranzystor mocy": "tranzystor",
    "mosfet": "tranzystor",
    "dioda led": "dioda",
    "led": "dioda",
}
_CATEGORY_SUBSTRINGS: tuple[tuple[str, str], ...] = (
    ("mikrokontroler", "mikrokontroler"),
    ("procesor", "procesor"),
    ("pamię", "pamięć"),
    ("wzmacniacz", "wzmacniacz"),
    ("regulator", "zasilanie"),
    ("stabilizator", "zasilanie"),
    ("przetwornic", "zasilanie"),
    ("zasilacz", "zasilanie"),
    ("zasilan", "zasilanie"),
    ("interfejs", "interfejs"),
    ("konwerter", "interfejs"),
    ("audio", "audio"),
    ("radiow", "moduł radiowy"),
    ("tranzystor", "tranzystor"),
    ("diod", "dioda"),
    ("kondensator", "kondensator"),
    ("rezystor", "rezystor"),
    ("cewk", "cewka"),
    ("transformator", "transformator"),
    ("przekaźnik", "przekaźnik"),
    ("czujnik", "czujnik"),
    ("wyświetlacz", "wyświetlacz"),
    ("złącz", "złącze"),
    ("przycisk", "złącze"),
    ("gniazd", "złącze"),
    ("silnik", "silnik"),
    ("kwarc", "układ scalony"),
    ("rezonator", "układ scalony"),
    ("układ scalon", "układ scalony"),
)

# Oznaczenia montażowe z laminatu. Jedna litera + 1-2 cyfry (R1, C12, U2) to zawsze laminat;
# jedna litera + 3-4 cyfry bywa prawdziwym oznaczeniem (C1815, D882, L293, J310), więc odrzucamy je
# tylko dla elementów pasywnych (patrz `_sanitize_part_number`).
_SHORT_DESIGNATOR_RE = re.compile(
    r"^(?:[RCUDQJLXPK]\d{1,2}|[RUX]\d{3,4}|(?:FB|TP|SW|LED|CON|PIN|JP|CN|IC|TR|VR|ZD)\d{1,3})$",
    re.IGNORECASE,
)
_LONG_DESIGNATOR_RE = re.compile(r"^[CDQJLPK]\d{3,4}$", re.IGNORECASE)
# Kategorie, dla których same cyfry lub litera z cyframi to wartość albo designator, a nie part number.
_PASSIVE_CATEGORIES = frozenset({"rezystor", "kondensator", "cewka"})
_SMD_RL_VALUE_RE = re.compile(r"^\d+[RK]\d+$", re.IGNORECASE)
_PORT_BUS_LABELS = frozenset(
    {
        "USB",
        "HDMI",
        "UART",
        "SPI",
        "I2C",
        "GND",
        "VCC",
        "VDD",
        "3V3",
        "5V",
        "12V",
        "110V",
        "220V",
        "DISPLAY",
        "ETHERNET",
    }
)
_RX_TX_RE = re.compile(r"^(?:RX|TX)[0-9]$", re.IGNORECASE)
_PASSIVE_VALUE_RE = re.compile(
    r"^\d+(?:[.,]\d+)?\s*(?:[uµnpkmg]?[fhvωr]|ohm|mhz|khz|hz)(?:\s+\d+(?:[.,]\d+)?v)?$",
    re.IGNORECASE,
)
# Liczba z częścią ułamkową (`32.768`, `16.000`) to częstotliwość lub wartość, nigdy oznaczenie.
_DECIMAL_NUMBER_RE = re.compile(r"^\d+[.,]\d+$")
_NUMERIC_ONLY_RE = re.compile(r"^\d+$")
_BRAND_ONLY_NAMES = frozenset(
    {
        "intel",
        "nxp",
        "ite",
        "jrc",
        "atmel",
        "ti",
        "st",
        "broadcom",
        "espressif",
        "samsung",
        "toshiba",
        "sony",
        "arduino",
        "vishay",
        "panasonic",
        "kemet",
        "microchip",
        "texas instruments",
        "stmicroelectronics",
    }
)


def _normalize_category(value: Any) -> Any:
    if value is None:
        return value
    cleaned = str(value).strip().casefold()
    if not cleaned:
        return ""
    if cleaned in _CATEGORY_SET:
        return cleaned
    if cleaned in _CATEGORY_SYNONYMS:
        return _CATEGORY_SYNONYMS[cleaned]
    for needle, mapped in _CATEGORY_SUBSTRINGS:
        if needle in cleaned:
            return mapped
    return "moduł"


def _sanitize_part_number(value: str | None, category: str | None = None) -> str | None:
    """Odrzuca napisy z laminatu, wartości pasywne i same nazwy firm.

    Same cyfry (`7805`, `555`, `4017`) i litera z 3-4 cyframi (`C1815`, `D882`) są prawdziwymi
    oznaczeniami układów, więc odrzucamy je tylko dla rezystorów, kondensatorów i cewek.
    """
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    upper = cleaned.upper()
    if (
        _SHORT_DESIGNATOR_RE.match(cleaned)
        or upper in _PORT_BUS_LABELS
        or _RX_TX_RE.match(cleaned)
        or _PASSIVE_VALUE_RE.match(cleaned)
        or _SMD_RL_VALUE_RE.match(cleaned)
        or _DECIMAL_NUMBER_RE.match(cleaned)
        or cleaned.casefold() in _BRAND_ONLY_NAMES
    ):
        return None
    is_passive = (category or "").strip().casefold() in _PASSIVE_CATEGORIES
    if is_passive and (_NUMERIC_ONLY_RE.match(cleaned) or _LONG_DESIGNATOR_RE.match(cleaned)):
        return None
    return cleaned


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

    @field_validator("category", mode="before")
    @classmethod
    def _normalize_category_field(cls, value: Any) -> Any:
        return _normalize_category(value)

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

    @model_validator(mode="after")
    def _filter_garbage_part_number(self) -> "VLMDetectionItem":
        # Po walidacji pól, bo filtr zależy od znormalizowanej kategorii.
        self.part_number = _sanitize_part_number(self.part_number, self.category)
        return self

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
            bbox = BBox.from_model_output(value)
        except ValidationError:
            bbox = None
        if bbox is None:
            # Częsta przyczyna: model podaje piksele zamiast skali 0..1000 (np. po zmianie modelu).
            logger.warning("Odrzucono bbox z VLM: %r", value)
        return bbox


class VLMScanResult(BaseModel):
    """Ustrukturyzowany wynik analizy jednego zdjęcia z modelu VLM.

    `device_manufacturer` i `device_model` odpowiadają kolumnom tabeli `devices`.
    """

    # Brak lub puste `summary` nie unieważnia poprawnych detekcji (patrz `_default_summary`).
    summary: str = Field(default=SUMMARY_FALLBACK, min_length=1)
    device_manufacturer: str | None = None
    device_model: str | None = None
    detections: list[VLMDetectionItem] = Field(default_factory=list)
    model_used: str | None = None

    @field_validator("summary", mode="before")
    @classmethod
    def _default_summary(cls, value: Any) -> Any:
        if value is None or (isinstance(value, str) and not value.strip()):
            return SUMMARY_FALLBACK
        return value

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


class ComponentCandidate(BaseModel):
    """Kandydat komponentu z bazy danych dla dopasowań niejednoznacznych."""

    id: int
    part_number: str
    name: str
    manufacturer: str | None = None
    category: str | None = None
    trust_points: int = 0
    match_reason: str


class IdentifiedDevice(BaseModel):
    """Rozpoznane urządzenie wraz z opcjonalnym dopasowaniem w tabeli `devices`."""

    manufacturer: str | None = None
    model: str | None = None
    matched_device_id: int | None = None
    manufacturer_doc_url: str | None = None
    trust_points: int | None = None
    trust_rank: TrustRank | None = None
    known_components: list[KnownDeviceComponent] = Field(default_factory=list)
    expected_components: list[KnownDeviceComponent] = Field(default_factory=list)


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
    verification: VerificationStatus = "visual_only"
    candidates: list[ComponentCandidate] = Field(default_factory=list)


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
