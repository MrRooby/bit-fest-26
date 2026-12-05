"""Deterministyczne generowanie bezpiecznych linków do dokumentacji (bez scrapingu)."""

import re
from urllib.parse import quote_plus

from app.modules.identification.schemas import VLMScanResult

_URL_LIKE_RE = re.compile(r"https?://|://", re.IGNORECASE)
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")
_ALNUM_RE = re.compile(r"[A-Za-z0-9]")
_SMD_CLEAN_RE = re.compile(r"^[A-Za-z0-9]{2,4}$")
_SMD_NOISE_RE = re.compile(
    r"^(?:[RCDUJ]\d{1,3}|(?:RX|TX)[0-9]|\d{2,4})$",
    re.IGNORECASE,
)
_SMD_PORT_LABELS = frozenset(
    {"USB", "HDMI", "GND", "VCC", "VDD", "3V3", "5V", "12V"}
)


def _sanitize_token(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = _CONTROL_CHARS_RE.sub("", raw).strip()
    if not cleaned or _URL_LIKE_RE.search(cleaned):
        return None
    return cleaned


def build_alldatasheet_url(part_number: str | None) -> str | None:
    """Buduje deterministyczny link wyszukiwania na AllDatasheet dla poprawnego oznaczenia."""
    cleaned = _sanitize_token(part_number)
    if not cleaned:
        return None
    if len(_ALNUM_RE.findall(cleaned)) < 3:
        return None
    return f"https://www.alldatasheet.com/view.jsp?Searchword={quote_plus(cleaned)}"


def build_smd_lookup_url(ocr_marking: str | None, part_number: str | None = None) -> str | None:
    """Buduje pomocniczy link do bazy krótkich kodów SMD (2-4 znaki) przy braku pełnego oznaczenia."""
    cleaned_ocr = _sanitize_token(ocr_marking)
    if not cleaned_ocr:
        return None
    compact_ocr = cleaned_ocr.replace(" ", "")
    if not _SMD_CLEAN_RE.match(compact_ocr):
        return None
    if compact_ocr.upper() in _SMD_PORT_LABELS or _SMD_NOISE_RE.match(compact_ocr):
        return None

    cleaned_part = _sanitize_token(part_number)
    if cleaned_part and cleaned_part.replace(" ", "").lower() != compact_ocr.lower():
        return None

    return f"https://www.smdcode.net/en/smd-code/{quote_plus(compact_ocr)}"


def enrich_scan_result_links(result: VLMScanResult) -> VLMScanResult:
    """Nadpisuje i uzupełnia deterministyczne linki dokumentacji dla wszystkich detekcji."""
    enriched_detections = [
        item.model_copy(
            update={
                "alldatasheet_search_url": build_alldatasheet_url(item.part_number),
                "smd_lookup_url": build_smd_lookup_url(item.ocr_marking, item.part_number),
            }
        )
        for item in result.detections
    ]
    return result.model_copy(update={"detections": enriched_detections})

