"""Wspólne fixture testów asystenta."""

import os

import pytest


@pytest.fixture(autouse=True)
def _clear_assistant_env(monkeypatch) -> None:
    """Testy nie zależą od ASSISTANT_*/LLM_* ustawionych w powłoce (np. po `source .env`)."""
    for var in list(os.environ):
        if var.startswith(("ASSISTANT_", "LLM_")):
            monkeypatch.delenv(var, raising=False)
