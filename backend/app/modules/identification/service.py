"""Warstwa serwisowa modułu identyfikacji komponentów i urządzeń."""

import asyncio
import logging

from app.core.trust import trust_rank
from app.modules.identification.ai.base import IdentificationProvider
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


class IdentificationDisabledError(Exception):
    """Moduł identyfikacji AI jest wyłączony w konfiguracji serwera."""


def _resolve_doc(
    match: ComponentMatch | None, fallback_search_url: str | None
) -> tuple[str | None, DocSource | None]:
    """Wybiera najlepszy link dokumentacji zgodnie z priorytetem z `PLAN.md`."""
    if match is not None:
        if match.manufacturer_doc_url:
            return match.manufacturer_doc_url, "manufacturer"
        if match.alldatasheet_url:
            return match.alldatasheet_url, "alldatasheet"
    if fallback_search_url:
        return fallback_search_url, "alldatasheet_search"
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

    async def _safe_find_component(
        self, part_number: str, manufacturer: str | None
    ) -> ComponentMatch | None:
        try:
            return await self._catalog.find_component(part_number, manufacturer)
        except Exception as exc:
            logger.warning(
                "Błąd odczytu komponentu '%s' z katalogu (%s: %s) — degradacja bez dopasowania DB.",
                part_number,
                type(exc).__name__,
                exc,
            )
            return None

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

        prepared_bytes = await asyncio.to_thread(
            prepare_image_bytes,
            raw_image_bytes,
            max_size_mb=self._settings.identification_max_image_mb,
            max_dimension_px=self._settings.identification_max_image_px,
        )

        vlm_result = await self._provider.analyze_image(prepared_bytes, scan_type)

        detections: list[IdentifiedDetection] = []
        for det in vlm_result.detections:
            comp_match: ComponentMatch | None = None
            if det.part_number:
                comp_match = await self._safe_find_component(
                    det.part_number, det.manufacturer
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
        if vlm_result.device_manufacturer or vlm_result.device_model:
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
                device_match.manufacturer_doc_url if device_match else None
            ),
            trust_points=device_match.trust_points if device_match else None,
            trust_rank=trust_rank(device_match.trust_points) if device_match else None,
            known_components=list(device_match.known_components) if device_match else [],
        )

        return IdentificationResponse(
            summary=vlm_result.summary,
            scan_type=scan_type,
            prompt_version=PROMPT_VERSION,
            model=self._settings.vlm_model,
            device=device,
            detections=detections,
        )
