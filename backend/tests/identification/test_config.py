"""Testy konfiguracji modułu identyfikacji."""

from app.modules.identification.config import IdentificationSettings

_ENV_VARS = (
    "IDENTIFICATION_ENABLED",
    "VLM_PROVIDER",
    "VLM_BASE_URL",
    "VLM_API_KEY",
    "VLM_MODEL",
    "VLM_MAX_CONCURRENCY",
    "VLM_QUEUE_TIMEOUT_SECONDS",
    "IDENTIFICATION_MAX_IMAGE_PX",
)


def test_default_settings_disable_module_and_target_local_ollama(monkeypatch) -> None:
    for var in _ENV_VARS:
        monkeypatch.delenv(var, raising=False)

    settings = IdentificationSettings(_env_file=None)
    assert settings.identification_enabled is False
    assert settings.vlm_provider == "openai_compatible"
    assert settings.vlm_base_url == "http://localhost:11434/v1"
    assert settings.vlm_model == "qwen3-vl:4b-instruct"
    assert settings.vlm_max_concurrency == 1
    assert settings.vlm_queue_timeout_seconds == 30.0
    assert settings.identification_max_image_px == 1280


def test_settings_can_be_overridden_from_env(monkeypatch) -> None:
    monkeypatch.setenv("IDENTIFICATION_ENABLED", "true")
    monkeypatch.setenv("VLM_BASE_URL", "https://openrouter.ai/api/v1")
    monkeypatch.setenv("VLM_MODEL", "google/gemma-4-31b-it:free")
    monkeypatch.setenv("VLM_MAX_CONCURRENCY", "4")
    monkeypatch.setenv("VLM_QUEUE_TIMEOUT_SECONDS", "5")

    settings = IdentificationSettings(_env_file=None)
    assert settings.identification_enabled is True
    assert settings.vlm_base_url == "https://openrouter.ai/api/v1"
    assert settings.vlm_model == "google/gemma-4-31b-it:free"
    assert settings.vlm_max_concurrency == 4
    assert settings.vlm_queue_timeout_seconds == 5.0
