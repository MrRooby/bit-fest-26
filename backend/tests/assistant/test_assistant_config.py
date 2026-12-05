"""Testy konfiguracji modułu asystenta."""

import pytest
from pydantic import ValidationError

from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.schemas import HARD_MAX_MESSAGE_CHARS

_ENV_VARS = (
    "ASSISTANT_ENABLED",
    "DATABASE_URL",
    "LLM_PROVIDER",
    "LLM_BASE_URL",
    "LLM_API_KEY",
    "LLM_MODEL",
    "LLM_MAX_CONCURRENCY",
    "LLM_QUEUE_TIMEOUT_SECONDS",
    "LLM_ENABLE_THINKING",
    "ASSISTANT_RATE_LIMIT_PER_MINUTE",
)


def _clean_env(monkeypatch) -> None:
    for var in _ENV_VARS:
        monkeypatch.delenv(var, raising=False)


def test_defaults_disable_module_and_target_nvidia_nim(monkeypatch) -> None:
    _clean_env(monkeypatch)

    settings = AssistantSettings(_env_file=None)
    assert settings.assistant_enabled is False
    assert settings.database_url is None
    assert settings.llm_provider == "openai_compatible"
    assert settings.llm_base_url == "https://integrate.api.nvidia.com/v1"
    assert settings.llm_api_key == ""
    assert settings.llm_max_concurrency == 2
    assert settings.llm_queue_timeout_seconds == 15.0
    assert settings.llm_temperature == 0.2
    assert settings.llm_max_tokens == 1200
    assert settings.llm_model == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert settings.llm_enable_thinking is False
    assert settings.assistant_rate_limit_per_minute == 30
    assert settings.is_ready is False
    assert settings.provider_type == "cloud"


def test_cloud_enabled_without_api_key_is_not_ready(monkeypatch) -> None:
    _clean_env(monkeypatch)
    monkeypatch.setenv("ASSISTANT_ENABLED", "true")

    settings = AssistantSettings(_env_file=None)
    assert settings.assistant_enabled is True
    assert settings.provider_type == "cloud"
    assert settings.is_ready is False


def test_local_enabled_without_api_key_is_ready(monkeypatch) -> None:
    _clean_env(monkeypatch)
    monkeypatch.setenv("ASSISTANT_ENABLED", "true")
    monkeypatch.setenv("LLM_BASE_URL", "http://localhost:11434/v1")

    settings = AssistantSettings(_env_file=None)
    assert settings.provider_type == "local"
    assert settings.is_ready is True


def test_settings_can_be_overridden_from_env(monkeypatch) -> None:
    _clean_env(monkeypatch)
    monkeypatch.setenv("ASSISTANT_ENABLED", "true")
    monkeypatch.setenv("DATABASE_URL", "mysql://roman:pass@127.0.0.1:3306/electro")
    monkeypatch.setenv("LLM_API_KEY", "nvapi-test")
    monkeypatch.setenv("LLM_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b")
    monkeypatch.setenv("LLM_MAX_CONCURRENCY", "4")
    monkeypatch.setenv("LLM_ENABLE_THINKING", "true")
    monkeypatch.setenv("ASSISTANT_RATE_LIMIT_PER_MINUTE", "15")

    settings = AssistantSettings(_env_file=None)
    assert settings.is_ready is True
    assert settings.database_url == "mysql://roman:pass@127.0.0.1:3306/electro"
    assert settings.llm_model == "nvidia/nemotron-3.5-lightning-30b-a3b"
    assert settings.llm_max_concurrency == 4
    assert settings.llm_enable_thinking is True
    assert settings.assistant_rate_limit_per_minute == 15


@pytest.mark.parametrize("raw_value", ["", "  ", "none", "None", "NONE"])
def test_thinking_none_and_empty_env_values_become_none(monkeypatch, raw_value: str) -> None:
    _clean_env(monkeypatch)
    monkeypatch.setenv("LLM_ENABLE_THINKING", raw_value)

    settings = AssistantSettings(_env_file=None)
    assert settings.llm_enable_thinking is None


@pytest.mark.parametrize(
    ("base_url", "expected"),
    [
        ("http://localhost:11434/v1", "local"),
        ("http://ollama:11434/v1", "local"),
        ("http://llm.local:8000/v1", "local"),
        ("http://127.0.0.1:11434/v1", "local"),
        ("http://192.168.1.50:11434/v1", "local"),
        ("http://10.0.0.8:8000/v1", "local"),
        ("http://172.17.0.2:8000/v1", "local"),
        ("https://integrate.api.nvidia.com/v1", "cloud"),
        ("https://8.8.8.8/v1", "cloud"),
    ],
)
def test_provider_type_detection(monkeypatch, base_url: str, expected: str) -> None:
    _clean_env(monkeypatch)
    monkeypatch.setenv("LLM_BASE_URL", base_url)

    assert AssistantSettings(_env_file=None).provider_type == expected


def test_settings_validation_rejects_invalid_values() -> None:
    with pytest.raises(ValidationError):
        AssistantSettings(_env_file=None, llm_base_url="   ")
    with pytest.raises(ValidationError):
        AssistantSettings(_env_file=None, llm_model="")
    with pytest.raises(ValidationError):
        AssistantSettings(_env_file=None, assistant_max_question_chars=HARD_MAX_MESSAGE_CHARS + 1)
    with pytest.raises(ValidationError):
        AssistantSettings(_env_file=None, assistant_rate_limit_per_minute=-1)
    with pytest.raises(ValidationError):
        AssistantSettings(_env_file=None, llm_provider="other")  # type: ignore[arg-type]
