"""Ustawienia ogólne backendu (baza, punkty, zaufanie, zdjęcia, wycena). Wartości z API.md."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class CoreSettings(BaseSettings):
    """Ustawienia wspólne dla wszystkich modułów, wczytywane ze zmiennych środowiskowych."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Ten sam URL co w module identyfikacji (np. mysql://user:haslo@db:3306/elektro).
    database_url: str = "mysql://elektro:elektro@localhost:3306/elektro"

    server_name: str = "Elektroświadomość"

    # Punkty za akcje (API.md, moduł points).
    points_instruction_added: int = 20
    points_device_added: int = 15
    points_item_sold: int = 10
    points_component_added: int = 5
    points_listing_added: int = 5
    points_item_bought: int = 5
    points_doc_added: int = 3
    points_forum_post_added: int = 2

    # Co ile punktów kolejny poziom użytkownika.
    level_step: int = Field(default=100, ge=1)

    # Waga głosu zaufania = poziom głosującego, najwyżej ten limit.
    vote_weight_cap: int = Field(default=5, ge=1)

    # Zdjęcia: upload może być większy, do bazy trafia skompresowany plik do image_max_stored_mb.
    image_max_upload_mb: int = Field(default=25, ge=1)
    image_max_stored_mb: int = Field(default=6, ge=1)
    image_max_px: int = Field(default=1280, ge=256)

    # Wycena: przeliczanie median raz dziennie, porcjami z przerwami.
    price_recompute_interval_hours: float = Field(default=24, gt=0)
    price_recompute_batch_size: int = Field(default=50, ge=1)
    price_recompute_batch_pause_seconds: float = Field(default=2.0, ge=0)
    price_recompute_enabled: bool = True
    # Pierwsze przeliczenie dopiero po tym czasie od startu (start aplikacji i testy nie czekają na bazę).
    price_recompute_initial_delay_seconds: float = Field(default=60, ge=0)

    # Stronicowanie list.
    page_default_limit: int = Field(default=50, ge=1)
    page_max_limit: int = Field(default=200, ge=1)


@lru_cache
def get_settings() -> CoreSettings:
    """Zwraca ustawienia (jedna instancja na proces)."""
    return CoreSettings()
