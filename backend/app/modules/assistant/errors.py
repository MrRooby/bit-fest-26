"""Mapowanie wyjątków asystenta na kontrakt błędów API (niezależne od frameworka).

Router FastAPI zwraca `JSONResponse(status_code=info.status_code, content=info.body,
headers=info.headers)` dla wyniku `map_assistant_error(exc)`; gdy wynik to None,
wyjątek nie należy do asystenta i powinien polecieć dalej.

Komunikaty są dla użytkownika końcowego: nie zawierają treści odpowiedzi dostawcy LLM
(ta trafia tylko do logów).
"""

from dataclasses import dataclass, field

from app.modules.assistant.ai.base import (
    LLMBusyError,
    LLMProviderError,
    LLMTimeoutError,
)
from app.modules.assistant.service import AssistantDisabledError, AssistantValidationError


@dataclass(frozen=True)
class AssistantErrorInfo:
    """Odpowiedź HTTP dla błędu asystenta."""

    status_code: int
    error: str
    message: str
    headers: dict[str, str] = field(default_factory=dict)

    @property
    def body(self) -> dict[str, str]:
        return {"error": self.error, "message": self.message}


def map_assistant_error(exc: Exception) -> AssistantErrorInfo | None:
    """Zwraca kod HTTP i treść błędu albo None dla wyjątków spoza asystenta."""
    if isinstance(exc, AssistantValidationError):
        return AssistantErrorInfo(422, "validation_error", str(exc))
    if isinstance(exc, AssistantDisabledError):
        return AssistantErrorInfo(
            503, "assistant_disabled", "Asystent AI jest wyłączony na tym serwerze."
        )
    if isinstance(exc, LLMBusyError):
        headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after is not None else {}
        return AssistantErrorInfo(
            503,
            "assistant_busy",
            "Asystent AI jest teraz zajęty. Spróbuj ponownie za chwilę.",
            headers,
        )
    if isinstance(exc, LLMTimeoutError):
        return AssistantErrorInfo(
            504, "assistant_timeout", "Asystent AI nie odpowiedział na czas. Spróbuj ponownie."
        )
    if isinstance(exc, LLMProviderError):
        # LLMUpstreamError (w tym 410 Gone), LLMResponseError i pozostałe błędy dostawcy.
        return AssistantErrorInfo(
            502,
            "assistant_upstream_error",
            "Usługa AI zwróciła błąd. Spróbuj ponownie później.",
        )
    return None
