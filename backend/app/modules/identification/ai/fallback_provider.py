"""Provider VLM z automatycznym przełączeniem na dostawcę zapasowego (fallback)."""

import logging

from app.modules.identification.ai.base import IdentificationProvider, VLMProviderError
from app.modules.identification.schemas import ScanType, VLMScanResult

logger = logging.getLogger(__name__)


class FallbackVLMProvider:
    """Wrapper łączący głównego providera VLM z zapasowym na wypadek awarii."""

    def __init__(
        self,
        primary: IdentificationProvider,
        fallback: IdentificationProvider,
        *,
        primary_model: str = "",
        fallback_model: str = "",
    ) -> None:
        self._primary = primary
        self._fallback = fallback
        self._primary_model = primary_model
        self._fallback_model = fallback_model

    async def analyze_image(
        self,
        image_bytes: bytes,
        scan_type: ScanType,
    ) -> VLMScanResult:
        """Próbuje analizy na providerze głównym, a przy błędzie VLM przełącza na zapasowy."""
        try:
            return await self._primary.analyze_image(image_bytes, scan_type)
        except VLMProviderError as exc:
            logger.warning(
                "Główny provider VLM (%s) zawiódł (%s: %s); przełączanie na fallback (%s).",
                self._primary_model or type(self._primary).__name__,
                type(exc).__name__,
                exc,
                self._fallback_model or type(self._fallback).__name__,
            )
            return await self._fallback.analyze_image(image_bytes, scan_type)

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
