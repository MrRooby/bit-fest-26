"""Konfiguracja modułu identyfikacji komponentów."""

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class IdentificationSettings(BaseSettings):
    """Ustawienia modułu identyfikacji wczytywane ze zmiennych środowiskowych."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    identification_enabled: bool = True

    vlm_provider: str = "openai_compatible"
    vlm_base_url: str = "http://localhost:11434/v1"
    vlm_api_key: str = "ollama"
    vlm_model: str = "qwen3-vl:4b-instruct"
    vlm_timeout_seconds: float = Field(default=60.0, gt=0.0)
    vlm_max_concurrency: int = Field(default=1, ge=1)
    vlm_temperature: float = Field(default=0.1, ge=0.0, le=2.0)
    vlm_max_tokens: int = Field(default=1500, ge=64)

    identification_max_image_mb: int = Field(default=10, ge=1)
    identification_max_image_px: int = Field(default=1280, ge=256)
    identification_retention_days: int = Field(default=30, ge=1)
    identification_tmp_dir: Path = Path("/tmp/elektroswiadomosc_identification")


def get_identification_settings() -> IdentificationSettings:
    """Zwraca świeżą instancję ustawień modułu identyfikacji."""
    return IdentificationSettings()
