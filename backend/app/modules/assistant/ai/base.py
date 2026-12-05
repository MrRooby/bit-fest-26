"""Wyjątki domenowe i protokół providera LLM.

Router (Etap 2) mapuje wyjątki na odpowiedzi HTTP:
- LLMBusyError -> 503 assistant_busy (+ Retry-After, jeśli znany),
- LLMUpstreamError (w tym LLMModelGoneError) i LLMResponseError -> 502 assistant_upstream_error,
- LLMTimeoutError -> 504 assistant_timeout.
"""

from typing import Any, Protocol

from app.modules.assistant.schemas import LLMResult


class LLMProviderError(Exception):
    """Bazowy błąd komunikacji lub przetwarzania po stronie modelu LLM."""


class LLMTimeoutError(LLMProviderError):
    """Przekroczono limit czasu oczekiwania na odpowiedź modelu LLM."""


class LLMBusyError(LLMProviderError):
    """Model zajęty: limit 429 u dostawcy albo brak wolnego slotu w backendzie."""

    def __init__(self, message: str, *, retry_after: int | None = None) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class LLMUpstreamError(LLMProviderError):
    """Serwer LLM zwrócił błąd HTTP albo połączenie się nie udało."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class LLMModelGoneError(LLMUpstreamError):
    """410 Gone: model wycofany z katalogu NVIDIA NIM. Administrator musi zmienić LLM_MODEL."""


class LLMResponseError(LLMProviderError):
    """Odpowiedź serwera LLM ma nieoczekiwaną strukturę albo jest pusta."""


class LLMProvider(Protocol):
    """Wspólny interfejs dostawców LLM (format wiadomości OpenAI chat)."""

    async def complete(self, messages: list[dict[str, Any]]) -> LLMResult:
        """Wysyła rozmowę do modelu i zwraca oczyszczoną odpowiedź."""
        ...

    async def aclose(self) -> None:
        """Zwalnia zasoby providera (np. połączenia HTTP)."""
        ...
