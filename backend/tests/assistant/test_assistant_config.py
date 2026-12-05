"""Testy konfiguracji modułu asystenta."""

from app.modules.assistant.config import AssistantSettings

_ENV_VARS = (
    "ASSISTANT_ENABLED",
    "LLM_PROVIDER",
    "LLM_BASE_URL",
    "LLM_API_KEY",
    "LLM_MODEL",
    "LLM_MAX_CONCURRENCY",
    "LLM_QUEUE_TIMEOUT_SECONDS",
    "LLM_ENABLE_THINKING",
)


def _clean_env(monkeypatch) -> None:
    for var in _ENV_VARS:
        monkeypatch.delenv(var, raising=False)


def test_defaults_disable_module_and_target_nvidia_nim(monkeypatch) -> None:
    _clean_env(monkeypatch)

    settings = AssistantSettings(_env_file=None)
    assert settings.assistant_enabled is False
    assert settings.llm_provider == "openai_compatible"
    assert settings.llm_base_url == "https://integrate.api.nvidia.com/v1"
    assert settings.llm_api_key == ""
    assert settings.llm_max_concurrency == 2
    assert settings.llm_queue_timeout_seconds == 15.0
    assert settings.llm_temperature == 0.2
    assert settings.llm_max_tokens == 1200
    assert settings.llm_model == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert settings.llm_enable_thinking is False
    assert settings.is_ready is False
    assert settings.provider_type == "cloud"


def test_enabled_without_api_key_is_not_ready(monkeypatch) -> None:
    _clean_env(monkeypatch)
    monkeypatch.setenv("ASSISTANT_ENABLED", "true")

    settings = AssistantSettings(_env_file=None)
    assert settings.assistant_enabled is True
    assert settings.is_ready is False


def test_settings_can_be_overridden_from_env(monkeypatch) -> None:
    _clean_env(monkeypatch)
    monkeypatch.setenv("ASSISTANT_ENABLED", "true")
    monkeypatch.setenv("LLM_API_KEY", "nvapi-test")
    monkeypatch.setenv("LLM_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b")
    monkeypatch.setenv("LLM_MAX_CONCURRENCY", "4")
    monkeypatch.setenv("LLM_ENABLE_THINKING", "true")

    settings = AssistantSettings(_env_file=None)
    assert settings.is_ready is True
    assert settings.llm_model == "nvidia/nemotron-3.5-lightning-30b-a3b"
    assert settings.llm_max_concurrency == 4
    assert settings.llm_enable_thinking is True


def test_local_base_url_is_reported_as_local(monkeypatch) -> None:
    _clean_env(monkeypatch)
    monkeypatch.setenv("LLM_BASE_URL", "http://localhost:11434/v1")

    assert AssistantSettings(_env_file=None).provider_type == "local"
