"""Provider VLM z automatycznym przełączeniem na dostawcę zapasowego (fallback)."""

import logging

from typing import Any

from app.modules.identification.ai.base import IdentificationProvider, VLMProviderError
from app.modules.identification.schemas import ScanType, VLMScanResult

logger = logging.getLogger(__name__)


_EXPLICIT_EMPTY_PHRASES = (
    "brak komponent",
    "brak widocznych",
    "puste",
    "bez elementów",
    "goły laminat",
    "nie przedstawia",
)


def _is_explicit_empty_pcb_summary(summary: str) -> bool:
    lowered = summary.casefold()
    return any(phrase in lowered for phrase in _EXPLICIT_EMPTY_PHRASES)


class FallbackVLMProvider:
    """Wrapper łączący głównego providera VLM z zapasowym na wypadek awarii."""

    def __init__(
        self,
        primary: IdentificationProvider,
        fallback: IdentificationProvider,
        *,
        primary_model: str = "",
        fallback_model: str = "",
        retry_on_empty_pcb: bool = False,
    ) -> None:
        self._primary = primary
        self._fallback = fallback
        self._primary_model = primary_model
        self._fallback_model = fallback_model
        self._retry_on_empty_pcb = retry_on_empty_pcb

    async def analyze_image(
        self,
        image_bytes: bytes,
        scan_type: ScanType,
    ) -> VLMScanResult:
        """Próbuje analizy na providerze głównym, a przy błędzie VLM przełącza na zapasowy."""
        try:
            result = await self._primary.analyze_image(image_bytes, scan_type)
            if (
                self._retry_on_empty_pcb
                and scan_type == "pcb"
                and not result.detections
                and not _is_explicit_empty_pcb_summary(result.summary)
            ):
                logger.info(
                    "Główny provider VLM (%s) zwrócił pustą listę detekcji PCB — próba na fallback (%s).",
                    self._primary_model or type(self._primary).__name__,
                    self._fallback_model or type(self._fallback).__name__,
                )
                try:
                    fallback_result = await self._fallback.analyze_image(
                        image_bytes, scan_type
                    )
                    if fallback_result.detections:
                        if fallback_result.model_used is None and self._fallback_model:
                            return fallback_result.model_copy(
                                update={"model_used": self._fallback_model}
                            )
                        return fallback_result
                except VLMProviderError as exc:
                    logger.warning(
                        "Fallback przy pustym wyniku PCB zawiódł (%s: %s) — zwracam wynik głównego.",
                        type(exc).__name__,
                        exc,
                    )

            if result.model_used is None and self._primary_model:
                return result.model_copy(update={"model_used": self._primary_model})
            return result
        except VLMProviderError as exc:
            logger.warning(
                "Główny provider VLM (%s) zawiódł (%s: %s); przełączanie na fallback (%s).",
                self._primary_model or type(self._primary).__name__,
                type(exc).__name__,
                exc,
                self._fallback_model or type(self._fallback).__name__,
            )
            result = await self._fallback.analyze_image(image_bytes, scan_type)
            if result.model_used is None and self._fallback_model:
                return result.model_copy(update={"model_used": self._fallback_model})
            return result

    async def aclose(self) -> None:
        """Zamyka oba providery, gwarantując zamknięcie drugiego nawet przy błędzie pierwszego."""
        first_error: Exception | None = None
        try:
            await self._primary.aclose()
        except Exception as exc:
            first_error = exc

        try:
            await self._fallback.aclose()
        except Exception as exc:
            if first_error is None:
                raise
            logger.warning(
                "Błąd zamykania fallback providera VLM po wcześniejszym błędzie głównego: %s",
                exc,
            )
            raise first_error from exc

        if first_error is not None:
            raise first_error

    async def refine_crop_ocr(self, crop_bytes: bytes) -> dict[str, Any] | None:
        """Deleguje drugi przebieg OCR do providera głównego, z zapasem na fallback."""
        for candidate in (self._primary, self._fallback):
            fn = getattr(candidate, "refine_crop_ocr", None)
            if callable(fn):
                try:
                    res = await fn(crop_bytes)
                    if res is not None:
                        return res
                except Exception:
                    continue
        return None
