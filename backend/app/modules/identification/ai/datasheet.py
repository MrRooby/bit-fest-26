"""Deterministyczne generowanie bezpiecznych linków do dokumentacji (bez scrapingu)."""

import re
from urllib.parse import quote_plus

from app.modules.identification.schemas import VLMScanResult

_URL_LIKE_RE = re.compile(r"https?://|://", re.IGNORECASE)
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")
_ALNUM_RE = re.compile(r"[A-Za-z0-9]")
_SMD_CLEAN_RE = re.compile(r"^[A-Za-z0-9]{2,4}$")


def _sanitize_token(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = _CONTROL_CHARS_RE.sub("", raw).strip()
    if not cleaned or _URL_LIKE_RE.search(cleaned):
        return None
    return cleaned


def build_alldatasheet_url(mpn: str | None) -> str | None:
    """Buduje deterministyczny link wyszukiwania na AllDatasheet dla poprawnego MPN."""
    cleaned = _sanitize_token(mpn)
    if not cleaned:
        return None
    if len(_ALNUM_RE.findall(cleaned)) < 3:
        return None
    return f"https://www.alldatasheet.com/view.jsp?Searchword={quote_plus(cleaned)}"


def build_smd_lookup_url(ocr_marking: str | None, mpn: str | None = None) -> str | None:
    """Buduje pomocniczy link do bazy krótkich kodów SMD (2-4 znaki) przy braku pełnego MPN."""
    cleaned_ocr = _sanitize_token(ocr_marking)
    if not cleaned_ocr:
        return None
    compact_ocr = cleaned_ocr.replace(" ", "")
    if not _SMD_CLEAN_RE.match(compact_ocr):
        return None

    cleaned_mpn = _sanitize_token(mpn)
    if cleaned_mpn and cleaned_mpn.replace(" ", "").lower() != compact_ocr.lower():
        return None

    return f"https://www.smdcode.net/en/smd-code/{quote_plus(compact_ocr)}"


def enrich_scan_result_links(result: VLMScanResult) -> VLMScanResult:
    """Nadpisuje i uzupełnia deterministyczne linki dokumentacji dla wszystkich detekcji."""
    enriched_detections = [
        item.model_copy(
            update={
                "datasheet_url": build_alldatasheet_url(item.mpn),
                "smd_lookup_url": build_smd_lookup_url(item.ocr_marking, item.mpn),
            }
        )
        for item in result.detections
    ]
    return result.model_copy(update={"detections": enriched_detections})

