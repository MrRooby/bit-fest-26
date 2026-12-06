"""Warstwa serwisowa modułu identyfikacji komponentów i urządzeń."""

import asyncio
import logging
import re
from urllib.parse import urlparse

from app.core.trust import trust_rank
from app.modules.identification.ai.base import IdentificationProvider, VLMTimeoutError
from app.modules.identification.ai.datasheet import (
    build_alldatasheet_url,
    enrich_scan_result_links,
)
from app.modules.identification.ai.prompts import PROMPT_VERSION
from app.modules.identification.catalog import (
    CatalogLookup,
    ComponentMatch,
    DeviceMatch,
    KnownDeviceComponent,
    NullCatalogLookup,
    normalize_part_number,
    strip_package_suffix,
)
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.image_utils import crop_image_region, prepare_image_bytes
from app.modules.identification.schemas import (
    BBox,
    ComponentCandidate,
    DocSource,
    IdentificationResponse,
    IdentificationStatusResponse,
    IdentifiedDetection,
    IdentifiedDevice,
    ScanType,
    VerificationStatus,
    VLMDetectionItem,
    VLMScanResult,
)

logger = logging.getLogger(__name__)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")
_DEDUP_IOU_THRESHOLD = 0.75
_CROP_OCR_CATEGORIES = frozenset(
    {
        "mikrokontroler",
        "procesor",
        "układ scalony",
        "zasilanie",
        "wzmacniacz",
        "pamięć",
        "interfejs",
    }
)
_DEVICE_CATEGORY_KEYWORDS: tuple[tuple[str, str], ...] = (
    ("mysz", "mysz"),
    ("trackball", "trackball"),
    ("smartwatch", "smartwatch"),
    ("zegar", "smartwatch"),
    ("smartfon", "telefon"),
    ("telefon", "telefon"),
    ("router", "router"),
    ("laptop", "laptop"),
    ("notebook", "laptop"),
    ("lutownic", "lutownica"),
    ("konsol", "konsola"),
    ("czytnik", "czytnik e-book"),
    ("e-book", "czytnik e-book"),
    ("tablet", "czytnik e-book"),
    ("komputer jednopłytk", "komputer jednopłytkowy"),
    ("płytka rozwojowa", "płytka rozwojowa"),
)


def _infer_device_category(summary: str) -> str | None:
    lowered = summary.casefold()
    for needle, category in _DEVICE_CATEGORY_KEYWORDS:
        if needle in lowered:
            return category
    return None


class IdentificationDisabledError(Exception):
    """Moduł identyfikacji AI jest wyłączony w konfiguracji serwera."""


def _sanitize_http_url(url: str | None) -> str | None:
    """Waliduje URL z katalogu i dopuszcza wyłącznie bezpieczne adresy http/https."""
    if not url:
        return None
    cleaned = url.strip()
    if not cleaned or _CONTROL_CHARS_RE.search(cleaned):
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        return None
    return cleaned


def _resolve_doc(
    match: ComponentMatch | None, fallback_search_url: str | None
) -> tuple[str | None, DocSource | None]:
    """Wybiera najlepszy link dokumentacji zgodnie z priorytetem z `PLAN.md`."""
    if match is not None:
        manufacturer_url = _sanitize_http_url(match.manufacturer_doc_url)
        if manufacturer_url:
            return manufacturer_url, "manufacturer"
        alldatasheet_url = _sanitize_http_url(match.alldatasheet_url)
        if alldatasheet_url:
            return alldatasheet_url, "alldatasheet"
    fallback_url = _sanitize_http_url(fallback_search_url)
    if fallback_url:
        return fallback_url, "alldatasheet_search"
    return None, None


def _bbox_iou(a: BBox, b: BBox) -> float:
    x_left = max(a.x, b.x)
    y_top = max(a.y, b.y)
    x_right = min(a.x + a.w, b.x + b.w)
    y_bottom = min(a.y + a.h, b.y + b.h)
    if x_right <= x_left or y_bottom <= y_top:
        return 0.0
    inter = (x_right - x_left) * (y_bottom - y_top)
    union = a.w * a.h + b.w * b.h - inter
    return inter / union if union > 0.0 else 0.0


def _deduplicate_detections(
    detections: list[VLMDetectionItem],
) -> list[VLMDetectionItem]:
    """Usuwa duplikaty o tym samym znormalizowanym part_number lub nakładającym się bbox."""
    kept: list[VLMDetectionItem] = []
    part_index: dict[str, int] = {}

    for det in detections:
        norm_part = normalize_part_number(det.part_number)
        if norm_part:
            existing_idx = part_index.get(norm_part)
            if existing_idx is not None:
                if det.confidence > kept[existing_idx].confidence:
                    kept[existing_idx] = det
                continue

        det_key = (det.category.strip().casefold(), det.name.strip().casefold())
        dup_idx: int | None = None
        if det.bbox is not None:
            for idx, prev in enumerate(kept):
                if prev.bbox is None:
                    continue
                prev_key = (prev.category.strip().casefold(), prev.name.strip().casefold())
                if prev_key == det_key and _bbox_iou(det.bbox, prev.bbox) >= _DEDUP_IOU_THRESHOLD:
                    dup_idx = idx
                    break

        if dup_idx is not None:
            if det.confidence > kept[dup_idx].confidence:
                old_norm = normalize_part_number(kept[dup_idx].part_number)
                if old_norm and part_index.get(old_norm) == dup_idx:
                    del part_index[old_norm]
                kept[dup_idx] = det
                if norm_part:
                    part_index[norm_part] = dup_idx
            continue

        if norm_part:
            part_index[norm_part] = len(kept)
        kept.append(det)

    return kept


def _drop_degenerate_bbox_runs(
    detections: list[VLMDetectionItem],
) -> list[VLMDetectionItem]:
    """Ucina widmowy ogon serii >= 3 detekcji o tym samym rozmiarze i stałym kroku przesunięcia."""
    if len(detections) < 3:
        return detections

    kept: list[VLMDetectionItem] = []
    run: list[VLMDetectionItem] = []

    def _same_group(a: VLMDetectionItem, b: VLMDetectionItem) -> bool:
        if a.bbox is None or b.bbox is None:
            return False
        if a.category.strip().casefold() != b.category.strip().casefold():
            return False
        if a.part_number and b.part_number and normalize_part_number(a.part_number) != normalize_part_number(b.part_number):
            return False
        return (
            abs(a.bbox.w - b.bbox.w) <= 0.015
            and abs(a.bbox.h - b.bbox.h) <= 0.015
        )

    for det in detections:
        if not run:
            run = [det]
            kept.append(det)
            continue

        if _same_group(run[-1], det):
            if len(run) >= 2:
                b0 = run[-2].bbox
                b1 = run[-1].bbox
                b2 = det.bbox
                assert b0 is not None and b1 is not None and b2 is not None
                dx1, dy1 = b1.x - b0.x, b1.y - b0.y
                dx2, dy2 = b2.x - b1.x, b2.y - b1.y
                if abs(dx2 - dx1) <= 0.02 and abs(dy2 - dy1) <= 0.02:
                    run.append(det)
                    continue
            run.append(det)
            kept.append(det)
        else:
            run = [det]
            kept.append(det)

    return kept


def _match_ocr_against_bom(
    det: VLMDetectionItem, known_components: list[KnownDeviceComponent]
) -> KnownDeviceComponent | None:
    """Dopasowuje part_number lub tokeny ocr_marking do BOM-u rozpoznanego urządzenia."""
    if not known_components:
        return None

    raw_sources = [s for s in (det.part_number, det.ocr_marking) if s]
    if not raw_sources:
        return None

    tokens: list[str] = []
    for raw in raw_sources:
        whole = normalize_part_number(raw)
        if len(whole) >= 4 and any(ch.isdigit() for ch in whole):
            tokens.append(whole)
        for piece in raw.split():
            norm_piece = normalize_part_number(piece)
            if len(norm_piece) >= 4 and any(ch.isdigit() for ch in norm_piece):
                tokens.append(norm_piece)

    if not tokens:
        return None

    matched: list[KnownDeviceComponent] = []
    for kc in known_components:
        kc_norm = normalize_part_number(kc.part_number)
        kc_base = strip_package_suffix(kc.part_number)
        if not kc_norm:
            continue
        for tok in tokens:
            if (
                tok == kc_norm
                or tok == kc_base
                or kc_norm.endswith(tok)
                or tok in kc_norm
            ):
                matched.append(kc)
                break

    if len(matched) == 1:
        return matched[0]
    if matched:
        exact = [
            kc
            for kc in matched
            if normalize_part_number(kc.part_number) in tokens
            or strip_package_suffix(kc.part_number) in tokens
        ]
        if len(exact) == 1:
            return exact[0]
    return None


class IdentificationService:
    """Orkiestruje przygotowanie obrazu w pamięci, inferencję VLM i odczyt z katalogu."""

    def __init__(
        self,
        settings: IdentificationSettings,
        provider: IdentificationProvider,
        catalog: CatalogLookup | None = None,
    ) -> None:
        self._settings = settings
        self._provider = provider
        self._catalog: CatalogLookup = catalog or NullCatalogLookup()
        self._decode_semaphore = asyncio.Semaphore(4)

    @property
    def settings(self) -> IdentificationSettings:
        """Zwraca bieżącą konfigurację modułu identyfikacji."""
        return self._settings

    def get_status(self) -> IdentificationStatusResponse:
        """Zwraca status dostępności i podstawowe limity modułu VLM."""
        return IdentificationStatusResponse(
            enabled=self._settings.identification_enabled,
            scan_types=["pcb", "device"],
            max_image_mb=self._settings.identification_max_image_mb,
            provider_type=self._settings.provider_type,
        )

    async def _safe_find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        try:
            return await self._catalog.find_device(manufacturer, model)
        except Exception as exc:
            logger.warning(
                "Błąd odczytu urządzenia (%s / %s) z katalogu (%s: %s) — degradacja bez dopasowania DB.",
                manufacturer,
                model,
                type(exc).__name__,
                exc,
            )
            return None

    async def _safe_reverse_bom(self, component_ids: list[int]) -> DeviceMatch | None:
        finder = getattr(self._catalog, "find_devices_by_components", None)
        if not callable(finder) or len(component_ids) < 2:
            return None
        try:
            matches = await finder(component_ids)
        except Exception as exc:
            logger.warning(
                "Błąd Reverse BOM dla komponentów %s (%s: %s).",
                component_ids,
                type(exc).__name__,
                exc,
            )
            return None
        return matches[0] if matches else None

    async def _safe_find_candidates(self, query: str) -> list[ComponentMatch]:
        finder = getattr(self._catalog, "find_component_candidates", None)
        if not callable(finder):
            return []
        try:
            return await finder(query, limit=3)
        except Exception as exc:
            logger.warning(
                "Błąd wyszukiwania kandydatów dla '%s' (%s: %s).",
                query,
                type(exc).__name__,
                exc,
            )
            return []

    async def _refine_detections_with_crops(
        self,
        raw_image_bytes: bytes,
        detections: list[VLMDetectionItem],
    ) -> list[VLMDetectionItem]:
        refine_fn = getattr(self._provider, "refine_crop_ocr", None)
        if not callable(refine_fn):
            return detections

        refined = list(detections)
        processed = 0
        limit = self._settings.vlm_crop_ocr_max_regions

        for idx, det in enumerate(refined):
            if processed >= limit:
                break
            if det.bbox is None:
                continue
            if det.category.strip().casefold() not in _CROP_OCR_CATEGORIES:
                continue
            if det.part_number is not None and det.confidence >= 0.80:
                continue

            processed += 1
            try:
                crop_bytes = await asyncio.to_thread(
                    crop_image_region,
                    raw_image_bytes,
                    x=det.bbox.x,
                    y=det.bbox.y,
                    w=det.bbox.w,
                    h=det.bbox.h,
                )
                patch = await refine_fn(crop_bytes)
            except Exception:
                continue
            if not isinstance(patch, dict):
                continue

            updates: dict[str, object] = {}
            for key in ("ocr_marking", "part_number", "manufacturer", "package_type"):
                if patch.get(key):
                    updates[key] = patch[key]
            if not updates:
                continue

            try:
                updated_item = VLMDetectionItem.model_validate(
                    {**det.model_dump(), **updates}
                )
            except Exception:
                continue

            temp_scan = enrich_scan_result_links(
                VLMScanResult(summary="tmp", detections=[updated_item])
            )
            refined[idx] = temp_scan.detections[0]

        return refined

    async def identify(
        self, raw_image_bytes: bytes, scan_type: ScanType
    ) -> IdentificationResponse:
        """Waliduje obraz w pamięci, wywołuje VLM i wzbogaca wynik o katalog."""
        if not self._settings.identification_enabled:
            raise IdentificationDisabledError(
                "Moduł identyfikacji AI jest wyłączony na tym serwerze."
            )

        async with self._decode_semaphore:
            prepared_bytes = await asyncio.to_thread(
                prepare_image_bytes,
                raw_image_bytes,
                max_size_mb=self._settings.identification_max_image_mb,
                max_dimension_px=self._settings.identification_max_image_px,
            )

        try:
            async with asyncio.timeout(self._settings.vlm_total_timeout_seconds):
                vlm_result = await self._provider.analyze_image(
                    prepared_bytes, scan_type
                )
        except TimeoutError as exc:
            raise VLMTimeoutError(
                "Przekroczono łączny limit czasu analizy VLM."
            ) from exc

        clean_detections = _drop_degenerate_bbox_runs(
            _deduplicate_detections(list(vlm_result.detections))
        )

        if (
            self._settings.vlm_enable_crop_ocr
            and scan_type == "pcb"
            and callable(getattr(self._provider, "refine_crop_ocr", None))
            and self._settings.vlm_crop_ocr_max_regions > 0
        ):
            clean_detections = await self._refine_detections_with_crops(
                raw_image_bytes, clean_detections
            )

        component_matches: dict[tuple[str, str | None], ComponentMatch | None] = {}
        db_failed = False

        async def _lookup_component(
            part_number: str, manufacturer: str | None
        ) -> ComponentMatch | None:
            nonlocal db_failed
            if db_failed:
                return None
            try:
                return await self._catalog.find_component(part_number, manufacturer)
            except Exception as exc:
                db_failed = True
                logger.warning(
                    "Błąd odczytu komponentu '%s' z katalogu (%s: %s) — degradacja bez dopasowania DB.",
                    part_number,
                    type(exc).__name__,
                    exc,
                )
                return None

        lookup_keys = list(
            dict.fromkeys(
                (det.part_number, det.manufacturer)
                for det in clean_detections
                if det.part_number
            )
        )
        if lookup_keys:
            results = await asyncio.gather(
                *(_lookup_component(pn, mfr) for pn, mfr in lookup_keys)
            )
            component_matches = dict(zip(lookup_keys, results))

        device_match: DeviceMatch | None = None
        if not db_failed and (
            vlm_result.device_manufacturer or vlm_result.device_model
        ):
            device_match = await self._safe_find_device(
                vlm_result.device_manufacturer, vlm_result.device_model
            )

        if device_match is None and not db_failed:
            confirmed_comp_ids = list(
                dict.fromkeys(
                    match.id
                    for match in component_matches.values()
                    if match is not None
                )
            )
            if len(confirmed_comp_ids) >= 2:
                device_match = await self._safe_reverse_bom(confirmed_comp_ids)

        known_bom = list(device_match.known_components) if device_match else []
        confirmed_bom_ids: set[int] = {
            match.id for match in component_matches.values() if match is not None
        }

        detections: list[IdentifiedDetection] = []
        for det in clean_detections:
            comp_match = (
                component_matches.get((det.part_number, det.manufacturer))
                if det.part_number
                else None
            )
            bom_match: KnownDeviceComponent | None = None
            if comp_match is None and known_bom:
                bom_match = _match_ocr_against_bom(det, known_bom)

            candidates: list[ComponentCandidate] = []
            verification: VerificationStatus

            if comp_match is not None:
                verification = "confirmed"
                matched_id = comp_match.id
                pts = comp_match.trust_points
                rank = trust_rank(comp_match.trust_points)
                resolved_part = det.part_number
                doc_url, doc_source = _resolve_doc(comp_match, det.alldatasheet_search_url)
            elif bom_match is not None:
                verification = "confirmed"
                matched_id = bom_match.component_id
                confirmed_bom_ids.add(bom_match.component_id)
                pts = bom_match.trust_points
                rank = trust_rank(bom_match.trust_points)
                resolved_part = det.part_number or bom_match.part_number
                fallback_url = det.alldatasheet_search_url or build_alldatasheet_url(
                    resolved_part
                )
                doc_url, doc_source = _resolve_doc(None, fallback_url)
            else:
                matched_id = None
                pts = None
                rank = None
                resolved_part = det.part_number
                doc_url, doc_source = _resolve_doc(None, det.alldatasheet_search_url)

                query_str = det.part_number or det.ocr_marking
                if not db_failed and query_str and len(normalize_part_number(query_str)) >= 4:
                    fuzzy_matches = await self._safe_find_candidates(query_str)
                    candidates = [
                        ComponentCandidate(
                            id=c.id,
                            part_number=c.part_number,
                            name=c.name,
                            manufacturer=c.manufacturer,
                            category=c.category,
                            trust_points=c.trust_points,
                            match_reason="fuzzy_part_match",
                        )
                        for c in fuzzy_matches[:3]
                    ]

                if not candidates and device_match is not None and det.bbox is not None and det.part_number is None:
                    det_cat = det.category.strip().casefold()
                    cat_matches = [
                        kc
                        for kc in known_bom
                        if kc.component_id not in confirmed_bom_ids
                        and kc.category
                        and kc.category.strip().casefold() == det_cat
                    ]
                    if 1 <= len(cat_matches) <= 3:
                        candidates = [
                            ComponentCandidate(
                                id=kc.component_id,
                                part_number=kc.part_number,
                                name=kc.name,
                                manufacturer=kc.manufacturer,
                                category=kc.category,
                                trust_points=kc.trust_points,
                                match_reason="device_bom_category",
                            )
                            for kc in cat_matches
                        ]

                if candidates:
                    verification = "candidate"
                elif det.bbox is not None or det.ocr_marking is not None or det.part_number is not None:
                    verification = "visual_only"
                else:
                    verification = "generic"

            detections.append(
                IdentifiedDetection(
                    category=det.category,
                    name=det.name,
                    manufacturer=det.manufacturer,
                    part_number=resolved_part,
                    package_type=det.package_type,
                    ocr_marking=det.ocr_marking,
                    function_description=det.function_description,
                    reusability_note=det.reusability_note,
                    confidence=det.confidence,
                    bbox=det.bbox,
                    matched_component_id=matched_id,
                    trust_points=pts,
                    trust_rank=rank,
                    doc_url=doc_url,
                    doc_source=doc_source,
                    smd_lookup_url=det.smd_lookup_url,
                    verification=verification,
                    candidates=candidates,
                )
            )

        expected_components = [
            kc for kc in known_bom if kc.component_id not in confirmed_bom_ids
        ]
        if (
            not expected_components
            and scan_type == "device"
            and device_match is None
            and not db_failed
        ):
            inferred_cat = _infer_device_category(vlm_result.summary)
            if inferred_cat:
                cat_finder = getattr(self._catalog, "find_category_components", None)
                if callable(cat_finder):
                    try:
                        expected_components = await cat_finder(inferred_cat, limit=5)
                    except Exception as exc:
                        logger.warning(
                            "Błąd fallbacku kategorii urządzenia '%s' (%s: %s).",
                            inferred_cat,
                            type(exc).__name__,
                            exc,
                        )

        device = IdentifiedDevice(
            manufacturer=(
                device_match.manufacturer
                if device_match
                else vlm_result.device_manufacturer
            ),
            model=device_match.model if device_match else vlm_result.device_model,
            matched_device_id=device_match.id if device_match else None,
            manufacturer_doc_url=(
                _sanitize_http_url(device_match.manufacturer_doc_url)
                if device_match
                else None
            ),
            trust_points=device_match.trust_points if device_match else None,
            trust_rank=trust_rank(device_match.trust_points) if device_match else None,
            known_components=known_bom,
            expected_components=expected_components,
        )

        return IdentificationResponse(
            summary=vlm_result.summary,
            scan_type=scan_type,
            prompt_version=PROMPT_VERSION,
            model=vlm_result.model_used or self._settings.vlm_model,
            device=device,
            detections=detections,
        )
