"""Bazowe wyjątki i protokół providera identyfikacji."""

from typing import Protocol

from app.modules.identification.schemas import ScanType, VLMScanResult


class VLMProviderError(Exception):
    """Bazowy błąd komunikacji lub przetwarzania po stronie modelu VLM."""


class VLMTimeoutError(VLMProviderError):
    """Przekroczono limit czasu oczekiwania na odpowiedź modelu VLM."""


class VLMBusyError(VLMProviderError):
    """Model jest zajęty dłużej niż dopuszczalny czas oczekiwania w kolejce."""


class VLMResponseParseError(VLMProviderError):
    """Odpowiedź modelu VLM nie jest poprawnym JSON zgodnym ze schematem."""


class IdentificationProvider(Protocol):
    """Wspólny interfejs dostawców identyfikacji komponentów i urządzeń."""

    async def analyze_image(self, image_bytes: bytes, scan_type: ScanType) -> VLMScanResult:
        """Analizuje przygotowany obraz JPEG (z pamięci) i zwraca ustrukturyzowany wynik."""
        ...

    async def aclose(self) -> None:
        """Zwalnia zasoby providera (np. połączenia HTTP)."""
        ...
