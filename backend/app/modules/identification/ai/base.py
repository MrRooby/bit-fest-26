"""Bazowe wyjątki i protokół providera identyfikacji."""

from pathlib import Path
from typing import Protocol

from app.modules.identification.schemas import ScanType, VLMScanResult


class VLMProviderError(Exception):
    """Bazowy błąd komunikacji lub przetwarzania po stronie modelu VLM."""


class VLMTimeoutError(VLMProviderError):
    """Przekroczono limit czasu oczekiwania na odpowiedź modelu VLM."""


class VLMResponseParseError(VLMProviderError):
    """Odpowiedź modelu VLM nie jest poprawnym JSON zgodnym ze schematem."""


class IdentificationProvider(Protocol):
    """Wspólny interfejs dostawców identyfikacji komponentów i urządzeń."""

    async def analyze_image(self, image_path: Path, scan_type: ScanType) -> VLMScanResult:
        """Analizuje obraz z dysku i zwraca ustrukturyzowany wynik identyfikacji."""
        ...

