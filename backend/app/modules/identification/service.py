"""Warstwa serwisowa modułu identyfikacji komponentów i urządzeń."""

import asyncio
import logging
import re
from urllib.parse import urlparse

from app.core.trust import trust_rank
from app.modules.identification.ai.base import IdentificationProvider, VLMTimeoutError
from app.modules.identification.ai.prompts import PROMPT_VERSION
from app.modules.identification.catalog import (
    CatalogLookup,
    ComponentMatch,
    DeviceMatch,
    NullCatalogLookup,
)
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.image_utils import prepare_image_bytes
from app.modules.identification.schemas import (
    DocSource,
    IdentificationResponse,
    IdentificationStatusResponse,
    IdentifiedDetection,
    IdentifiedDevice,
    ScanType,
)

logger = logging.getLogger(__name__)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")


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
                for det in vlm_result.detections
                if det.part_number
            )
        )
        if lookup_keys:
            results = await asyncio.gather(
                *(_lookup_component(pn, mfr) for pn, mfr in lookup_keys)
            )
            component_matches = dict(zip(lookup_keys, results))

        detections: list[IdentifiedDetection] = []
        for det in vlm_result.detections:
            comp_match = (
                component_matches.get((det.part_number, det.manufacturer))
                if det.part_number
                else None
            )

            doc_url, doc_source = _resolve_doc(comp_match, det.alldatasheet_search_url)
            detections.append(
                IdentifiedDetection(
                    category=det.category,
                    name=det.name,
                    manufacturer=det.manufacturer,
                    part_number=det.part_number,
                    package_type=det.package_type,
                    ocr_marking=det.ocr_marking,
                    function_description=det.function_description,
                    reusability_note=det.reusability_note,
                    confidence=det.confidence,
                    bbox=det.bbox,
                    matched_component_id=comp_match.id if comp_match else None,
                    trust_points=comp_match.trust_points if comp_match else None,
                    trust_rank=trust_rank(comp_match.trust_points) if comp_match else None,
                    doc_url=doc_url,
                    doc_source=doc_source,
                    smd_lookup_url=det.smd_lookup_url,
                )
            )

        device_match: DeviceMatch | None = None
        if not db_failed and (
            vlm_result.device_manufacturer or vlm_result.device_model
        ):
            device_match = await self._safe_find_device(
                vlm_result.device_manufacturer, vlm_result.device_model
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
            known_components=list(device_match.known_components) if device_match else [],
        )

        return IdentificationResponse(
            summary=vlm_result.summary,
            scan_type=scan_type,
            prompt_version=PROMPT_VERSION,
            model=vlm_result.model_used or self._settings.vlm_model,
            device=device,
            detections=detections,
        )
