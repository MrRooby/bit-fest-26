"""Testy konfiguracji modułu identyfikacji."""

import pytest

from app.modules.identification.config import IdentificationSettings

_ENV_VARS = (
    "IDENTIFICATION_ENABLED",
    "DATABASE_URL",
    "VLM_PROVIDER",
    "VLM_BASE_URL",
    "VLM_API_KEY",
    "VLM_MODEL",
    "VLM_MAX_CONCURRENCY",
    "VLM_QUEUE_TIMEOUT_SECONDS",
    "VLM_DISABLE_THINKING",
    "VLM_FALLBACK_BASE_URL",
    "VLM_FALLBACK_API_KEY",
    "VLM_FALLBACK_MODEL",
    "VLM_FALLBACK_TIMEOUT_SECONDS",
    "VLM_FALLBACK_MAX_CONCURRENCY",
    "VLM_TOTAL_TIMEOUT_SECONDS",
    "IDENTIFICATION_MAX_IMAGE_PX",
    "IDENTIFICATION_TEMP_DIR",
    "IDENTIFICATION_RATE_LIMIT_PER_MINUTE",
)


def test_default_settings_disable_module_and_target_local_ollama(monkeypatch) -> None:
    for var in _ENV_VARS:
        monkeypatch.delenv(var, raising=False)

    settings = IdentificationSettings(_env_file=None)
    assert settings.identification_enabled is False
    assert settings.database_url is None
    assert settings.vlm_provider == "openai_compatible"
    assert settings.vlm_base_url == "http://localhost:11434/v1"
    assert settings.vlm_model == "qwen3-vl:4b-instruct"
    assert settings.vlm_total_timeout_seconds == 70.0
    assert settings.vlm_max_concurrency == 1
    assert settings.vlm_queue_timeout_seconds == 30.0
    assert settings.vlm_disable_thinking is True
    assert settings.identification_max_image_px == 1280
    assert settings.identification_temp_dir is None
    assert settings.identification_rate_limit_per_minute == 30
    assert settings.provider_type == "local"
    assert settings.build_fallback_settings() is None


def test_settings_can_be_overridden_from_env(monkeypatch) -> None:
    monkeypatch.setenv("IDENTIFICATION_ENABLED", "true")
    monkeypatch.setenv("DATABASE_URL", "mysql://elektro:pass@mariadb:3306/elektro")
    monkeypatch.setenv("VLM_BASE_URL", "https://openrouter.ai/api/v1")
    monkeypatch.setenv("VLM_MODEL", "google/gemma-4-31b-it:free")
    monkeypatch.setenv("VLM_MAX_CONCURRENCY", "4")
    monkeypatch.setenv("VLM_QUEUE_TIMEOUT_SECONDS", "5")
    monkeypatch.setenv("VLM_DISABLE_THINKING", "false")

    settings = IdentificationSettings(_env_file=None)
    assert settings.identification_enabled is True
    assert settings.database_url == "mysql://elektro:pass@mariadb:3306/elektro"
    assert settings.vlm_base_url == "https://openrouter.ai/api/v1"
    assert settings.vlm_model == "google/gemma-4-31b-it:free"
    assert settings.vlm_max_concurrency == 4
    assert settings.vlm_queue_timeout_seconds == 5.0
    assert settings.vlm_disable_thinking is False
    assert settings.provider_type == "cloud"


@pytest.mark.parametrize(
    ("base_url", "expected"),
    [
        ("http://localhost:11434/v1", "local"),
        ("http://127.0.0.1:11434/v1", "local"),
        ("http://[::1]:11434/v1", "local"),
        ("http://192.168.1.50:11434/v1", "local"),
        ("http://10.0.0.15:11434/v1", "local"),
        ("http://ollama:11434/v1", "local"),
        ("http://host.docker.internal:11434/v1", "local"),
        ("http://gpu-box.local:11434/v1", "local"),
        ("http://8.8.8.8:11434/v1", "cloud"),
        ("https://openrouter.ai/api/v1", "cloud"),
        ("https://integrate.api.nvidia.com/v1", "cloud"),
    ],
)
def test_provider_type_distinguishes_local_and_cloud_hosts(
    base_url: str, expected: str
) -> None:
    settings = IdentificationSettings(_env_file=None, vlm_base_url=base_url)
    assert settings.provider_type == expected


def test_provider_type_returns_cloud_when_fallback_is_cloud() -> None:
    cloud_fallback = IdentificationSettings(
        _env_file=None,
        vlm_base_url="http://ollama:11434/v1",
        vlm_fallback_base_url="https://openrouter.ai/api/v1",
        vlm_fallback_model="google/gemma-4-31b-it:free",
    )
    assert cloud_fallback.provider_type == "cloud"

    local_fallback = IdentificationSettings(
        _env_file=None,
        vlm_base_url="http://ollama:11434/v1",
        vlm_fallback_base_url="http://192.168.1.99:11434/v1",
        vlm_fallback_model="qwen3-vl:8b-instruct",
    )
    assert local_fallback.provider_type == "local"


def test_build_fallback_settings_requires_both_url_and_model() -> None:
    incomplete = IdentificationSettings(
        _env_file=None,
        vlm_fallback_base_url="https://openrouter.ai/api/v1",
        vlm_fallback_model="   ",
    )
    assert incomplete.build_fallback_settings() is None

    configured = IdentificationSettings(
        _env_file=None,
        vlm_fallback_base_url=" https://integrate.api.nvidia.com/v1 ",
        vlm_fallback_api_key=" nvapi-test ",
        vlm_fallback_model=" nvidia/nemotron-3.5-super-vl-120b-a12b ",
        vlm_fallback_timeout_seconds=45.0,
        vlm_fallback_max_concurrency=3,
    )
    fallback = configured.build_fallback_settings()
    assert fallback is not None
    assert fallback.vlm_base_url == "https://integrate.api.nvidia.com/v1"
    assert fallback.vlm_api_key == "nvapi-test"
    assert fallback.vlm_model == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert fallback.vlm_timeout_seconds == 45.0
    assert fallback.vlm_max_concurrency == 3
    assert fallback.vlm_fallback_base_url is None
