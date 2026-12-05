"""Konfiguracja modułu asystenta Q&A (LLM)."""

import ipaddress
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.modules.assistant.schemas import HARD_MAX_MESSAGE_CHARS

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "0.0.0.0", "host.docker.internal", "ollama"}


class AssistantSettings(BaseSettings):
    """Ustawienia modułu asystenta wczytywane ze zmiennych środowiskowych."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Moduł jest opcjonalny: community serwer bez klucza API działa bez niego.
    assistant_enabled: bool = False

    # Opcjonalny URL bazy MariaDB (brak = brak kontekstu z bazy).
    database_url: str | None = None

    llm_provider: Literal["openai_compatible"] = "openai_compatible"
    llm_base_url: str = "https://integrate.api.nvidia.com/v1"
    # Klucz wyłącznie w .env, nigdy w repozytorium ani w aplikacji mobilnej.
    llm_api_key: str = ""
    # Wybrany w porównaniu modeli NIM (12.2026): ~2-5 s na odpowiedź, dobra polszczyzna.
    # Zapas: nvidia/nemotron-3.5-lightning-30b-a3b.
    llm_model: str = "nvidia/nemotron-3.5-super-vl-120b-a12b"
    llm_timeout_seconds: float = Field(default=45.0, gt=0.0)
    llm_max_concurrency: int = Field(default=2, ge=1)
    # Ile żądanie czeka na wolny slot, zanim backend odpowie "zajęte".
    llm_queue_timeout_seconds: float = Field(default=15.0, gt=0.0)
    llm_temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    llm_max_tokens: int = Field(default=1200, ge=64)
    # Przełącznik trybu "thinking" modeli NIM (chat_template_kwargs.enable_thinking).
    # Domyślnie wyłączony: z rozumowaniem odpowiedzi NIM trwają dziesiątki sekund.
    # None (w .env: "" lub "none") = nie wysyłamy parametru.
    llm_enable_thinking: bool | None = False

    assistant_max_question_chars: int = Field(default=1000, ge=50, le=HARD_MAX_MESSAGE_CHARS)
    # Krótka historia rozmowy przekazywana przez aplikację w każdym żądaniu.
    assistant_max_history_turns: int = Field(default=6, ge=0)
    assistant_max_history_chars: int = Field(default=4000, ge=0)
    assistant_rate_limit_per_minute: int = Field(default=30, ge=0)

    @field_validator("llm_enable_thinking", mode="before")
    @classmethod
    def _parse_optional_thinking(cls, value: Any) -> Any:
        if isinstance(value, str) and value.strip().lower() in {"", "none"}:
            return None
        return value

    @field_validator("llm_base_url", "llm_model")
    @classmethod
    def _require_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Wartość nie może być pusta.")
        return cleaned

    @property
    def is_ready(self) -> bool:
        """Moduł włączony i gotowy: lokalnie bez klucza API, w chmurze wymaga LLM_API_KEY."""
        if not (self.assistant_enabled and self.llm_base_url.strip() and self.llm_model.strip()):
            return False
        if self.provider_type == "local":
            return True
        return bool(self.llm_api_key.strip())

    @property
    def provider_type(self) -> Literal["cloud", "local"]:
        """Czy LLM działa lokalnie (np. Ollama), czy w chmurze (np. NVIDIA NIM)."""
        host = (urlparse(self.llm_base_url).hostname or "").lower()
        if not host:
            return "cloud"
        if host in _LOCAL_HOSTS or host.endswith(".local"):
            return "local"
        try:
            ip = ipaddress.ip_address(host)
        except ValueError:
            return "cloud"
        return "local" if (ip.is_private or ip.is_loopback) else "cloud"


def get_assistant_settings() -> AssistantSettings:
    """Zwraca świeżą instancję ustawień modułu asystenta."""
    return AssistantSettings()
