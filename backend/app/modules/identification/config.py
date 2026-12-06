"""Konfiguracja modułu identyfikacji komponentów."""

import ipaddress
from typing import Literal
from urllib.parse import urlparse

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1", "ollama", "host.docker.internal"})


def _is_local_url(url: str) -> bool:
    """Sprawdza, czy URL wskazuje na lokalny/prywatny host lub adres pętli zwrotnej."""
    host = (urlparse(url).hostname or "").strip().lower()
    if not host:
        return False
    if host in _LOCAL_HOSTS or host.endswith(".local"):
        return True
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_private or ip.is_loopback


class IdentificationSettings(BaseSettings):
    """Ustawienia modułu identyfikacji wczytywane ze zmiennych środowiskowych."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Moduł jest opcjonalny: community serwer bez konfiguracji AI działa bez niego.
    identification_enabled: bool = False

    # Opcjonalny URL bazy MariaDB (brak = NullCatalogLookup).
    database_url: str | None = None

    vlm_provider: str = "openai_compatible"
    vlm_base_url: str = "http://localhost:11434/v1"
    vlm_api_key: str = "ollama"
    vlm_model: str = "qwen3-vl:4b-instruct"
    vlm_timeout_seconds: float = Field(default=60.0, gt=0.0)
    vlm_total_timeout_seconds: float = Field(default=70.0, gt=0.0)
    vlm_max_concurrency: int = Field(default=1, ge=1)
    # Ile żądanie czeka na wolny slot modelu, zanim backend odpowie "zajęte".
    vlm_queue_timeout_seconds: float = Field(default=30.0, gt=0.0)
    vlm_temperature: float = Field(default=0.1, ge=0.0, le=2.0)
    vlm_max_tokens: int = Field(default=3000, ge=64)
    vlm_frequency_penalty: float = Field(default=0.0, ge=0.0, le=2.0)
    # Wyłącza tryb thinking tam, gdzie endpoint OpenAI-compatible go wspiera (np. NVIDIA NIM).
    vlm_disable_thinking: bool = True

    # Opcjonalny zapasowy dostawca VLM uruchamiany przy błędzie głównego dostawcy.
    vlm_fallback_base_url: str | None = None
    vlm_fallback_api_key: str | None = None
    vlm_fallback_model: str | None = None
    vlm_fallback_timeout_seconds: float = Field(default=60.0, gt=0.0)
    vlm_fallback_max_concurrency: int = Field(default=2, ge=1)

    identification_max_image_mb: int = Field(default=10, ge=1)
    identification_max_image_px: int = Field(default=1280, ge=256)
    identification_temp_dir: str | None = None
    identification_rate_limit_per_minute: int = Field(default=30, ge=0)
    vlm_enable_crop_ocr: bool = False
    vlm_crop_ocr_max_regions: int = Field(default=3, ge=0, le=8)

    @property
    def provider_type(self) -> Literal["local", "cloud"]:
        """Określa, czy główny model lub skonfigurowany fallback działa w zewnętrznej chmurze."""
        if not _is_local_url(self.vlm_base_url):
            return "cloud"
        if (fallback := self.build_fallback_settings()) is not None:
            if not _is_local_url(fallback.vlm_base_url):
                return "cloud"
        return "local"

    def build_fallback_settings(self) -> "IdentificationSettings | None":
        """Buduje konfigurację zapasowego providera VLM, jeśli podano oba wymagane pola."""
        base_url = (self.vlm_fallback_base_url or "").strip()
        model = (self.vlm_fallback_model or "").strip()
        if not base_url or not model:
            return None

        return self.model_copy(
            update={
                "vlm_base_url": base_url,
                "vlm_api_key": (self.vlm_fallback_api_key or "").strip(),
                "vlm_model": model,
                "vlm_timeout_seconds": self.vlm_fallback_timeout_seconds,
                "vlm_max_concurrency": self.vlm_fallback_max_concurrency,
                "vlm_fallback_base_url": None,
                "vlm_fallback_api_key": None,
                "vlm_fallback_model": None,
            }
        )


def get_identification_settings() -> IdentificationSettings:
    """Zwraca świeżą instancję ustawień modułu identyfikacji."""
    return IdentificationSettings()
