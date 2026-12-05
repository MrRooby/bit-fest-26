"""Testy konfiguracji modułu identyfikacji."""

from pathlib import Path

from app.modules.identification.config import IdentificationSettings


def test_default_settings_target_local_qwen3_vl_4b(monkeypatch) -> None:
    for var in (
        "IDENTIFICATION_ENABLED",
        "VLM_PROVIDER",
        "VLM_BASE_URL",
        "VLM_API_KEY",
        "VLM_MODEL",
        "VLM_MAX_CONCURRENCY",
        "IDENTIFICATION_MAX_IMAGE_PX",
    ):
        monkeypatch.delenv(var, raising=False)

    settings = IdentificationSettings(_env_file=None)
    assert settings.identification_enabled is True
    assert settings.vlm_provider == "openai_compatible"
    assert settings.vlm_base_url == "http://localhost:11434/v1"
    assert settings.vlm_model == "qwen3-vl:4b-instruct"
    assert settings.vlm_max_concurrency == 1
    assert settings.identification_max_image_px == 1280
    assert settings.identification_retention_days == 30


def test_settings_can_be_overridden_from_env(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("IDENTIFICATION_ENABLED", "false")
    monkeypatch.setenv("VLM_BASE_URL", "https://openrouter.ai/api/v1")
    monkeypatch.setenv("VLM_MODEL", "google/gemini-2.5-flash")
    monkeypatch.setenv("VLM_MAX_CONCURRENCY", "4")
    monkeypatch.setenv("IDENTIFICATION_TMP_DIR", str(tmp_path))

    settings = IdentificationSettings(_env_file=None)
    assert settings.identification_enabled is False
    assert settings.vlm_base_url == "https://openrouter.ai/api/v1"
    assert settings.vlm_model == "google/gemini-2.5-flash"
    assert settings.vlm_max_concurrency == 4
    assert settings.identification_tmp_dir == tmp_path
