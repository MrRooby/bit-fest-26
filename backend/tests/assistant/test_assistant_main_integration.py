"""Testy integracyjne spinające moduły identification i assistant w `app.main.create_app`."""

import os
from typing import Any

from fastapi.testclient import TestClient
import pytest

from app.main import create_app
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import ComponentInfo, InMemoryKnowledgeLookup
from app.modules.assistant.schemas import LLMResult
from app.modules.assistant.service import AssistantService
from app.modules.identification.catalog import InMemoryCatalogLookup
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.schemas import ScanType, VLMScanResult


@pytest.fixture(autouse=True)
def _isolated_env(monkeypatch, tmp_path) -> None:
    """Izoluje testy od lokalnego `.env` i zmiennych `IDENTIFICATION_*`/`VLM_*` w powłoce."""
    monkeypatch.chdir(tmp_path)
    for var in list(os.environ):
        if var.startswith(("IDENTIFICATION_", "VLM_", "ASSISTANT_", "LLM_")) or var == "DATABASE_URL":
            monkeypatch.delenv(var, raising=False)


class _StubVLMProvider:
    def __init__(self, *, close_error: Exception | None = None) -> None:
        self.close_error = close_error
        self.closed = False

    async def analyze_image(self, image_bytes: bytes, scan_type: ScanType) -> VLMScanResult:
        return VLMScanResult(summary="ok")

    async def aclose(self) -> None:
        self.closed = True
        if self.close_error is not None:
            raise self.close_error


class _StubCatalog(InMemoryCatalogLookup):
    def __init__(self) -> None:
        super().__init__()
        self.closed = False

    async def aclose(self) -> None:
        self.closed = True


class _StubLLMProvider:
    def __init__(self, *, close_error: Exception | None = None) -> None:
        self.close_error = close_error
        self.closed = False

    async def complete(self, messages: list[dict[str, Any]]) -> LLMResult:
        return LLMResult(answer="NE555 to timer.", model="fake-llm")

    async def aclose(self) -> None:
        self.closed = True
        if self.close_error is not None:
            raise self.close_error


class _StubKnowledge(InMemoryKnowledgeLookup):
    def __init__(self) -> None:
        super().__init__(components=[ComponentInfo(id=1, part_number="NE555", name="Timer")])
        self.closed = False

    async def aclose(self) -> None:
        self.closed = True


def test_create_app_mounts_health_identification_and_assistant_routes() -> None:
    app = create_app()
    paths = app.openapi()["paths"]

    assert "get" in paths["/health"]
    assert "get" in paths["/api/identification/status"]
    assert "post" in paths["/api/identification/identify"]
    assert "get" in paths["/api/assistant/status"]
    assert "post" in paths["/api/assistant/ask"]


def test_default_app_health_and_both_modules_disabled() -> None:
    app = create_app()
    with TestClient(app) as client:
        health_resp = client.get("/health")
        ident_status = client.get("/api/identification/status")
        assistant_status = client.get("/api/assistant/status")

    assert health_resp.status_code == 200
    assert health_resp.json() == {"status": "ok"}

    assert ident_status.status_code == 200
    assert ident_status.json()["enabled"] is False

    assert assistant_status.status_code == 200
    assert assistant_status.json()["enabled"] is False


def test_validation_errors_return_common_schema_for_both_modules() -> None:
    app = create_app()
    with TestClient(app) as client:
        assistant_resp = client.post("/api/assistant/ask", json={"question": "   "})
        ident_resp = client.post("/api/identification/identify", data={"scan_type": "pcb"})

    assert assistant_resp.status_code == 422
    assert assistant_resp.json() == {
        "error": "validation_error",
        "message": "Nieprawidłowe dane żądania.",
    }

    assert ident_resp.status_code == 422
    assert ident_resp.json() == {
        "error": "validation_error",
        "message": "Nieprawidłowe dane żądania.",
    }


def test_create_app_preserves_identification_kwargs_and_wires_assistant_kwargs() -> None:
    ident_settings = IdentificationSettings(_env_file=None, identification_enabled=True)
    assistant_settings = AssistantSettings(
        _env_file=None,
        assistant_enabled=True,
        llm_api_key="nvapi-test",
    )
    knowledge = _StubKnowledge()
    service = AssistantService(assistant_settings, _StubLLMProvider(), knowledge)

    app = create_app(
        settings=ident_settings,
        provider=_StubVLMProvider(),
        catalog=_StubCatalog(),
        assistant_settings=assistant_settings,
        assistant_knowledge=knowledge,
        assistant_service=service,
    )
    with TestClient(app) as client:
        assert client.get("/api/identification/status").json()["enabled"] is True
        assert client.get("/api/assistant/status").json()["enabled"] is True
        ask_resp = client.post("/api/assistant/ask", json={"question": "Do czego NE555?"})

    assert ask_resp.status_code == 200
    assert ask_resp.json()["answer"] == "NE555 to timer."
    assert ask_resp.json()["sources"][0]["id"] == 1


def test_shutdown_assistant_runs_even_when_identification_shutdown_raises() -> None:
    vlm_provider = _StubVLMProvider(close_error=RuntimeError("vlm close boom"))
    vlm_catalog = _StubCatalog()
    llm_provider = _StubLLMProvider()
    knowledge = _StubKnowledge()
    assistant_settings = AssistantSettings(
        _env_file=None,
        assistant_enabled=True,
        llm_api_key="nvapi-test",
    )
    service = AssistantService(assistant_settings, llm_provider, knowledge)

    app = create_app(
        settings=IdentificationSettings(_env_file=None),
        provider=vlm_provider,
        catalog=vlm_catalog,
        assistant_service=service,
    )

    with pytest.raises(RuntimeError, match="vlm close boom"):
        with TestClient(app) as client:
            app.state.identification_owns_provider = True
            app.state.identification_owns_catalog = True
            app.state.assistant_owns_service = True
            app.state.assistant_owns_knowledge = True
            assert client.get("/health").status_code == 200

    assert vlm_provider.closed is True
    assert vlm_catalog.closed is True
    assert llm_provider.closed is True
    assert knowledge.closed is True


def test_shutdown_identification_runs_even_when_assistant_shutdown_raises() -> None:
    vlm_provider = _StubVLMProvider()
    vlm_catalog = _StubCatalog()
    llm_provider = _StubLLMProvider(close_error=RuntimeError("assistant close boom"))
    knowledge = _StubKnowledge()
    assistant_settings = AssistantSettings(
        _env_file=None,
        assistant_enabled=True,
        llm_api_key="nvapi-test",
    )
    service = AssistantService(assistant_settings, llm_provider, knowledge)

    app = create_app(
        settings=IdentificationSettings(_env_file=None),
        provider=vlm_provider,
        catalog=vlm_catalog,
        assistant_service=service,
    )

    with pytest.raises(RuntimeError, match="assistant close boom"):
        with TestClient(app) as client:
            app.state.identification_owns_provider = True
            app.state.identification_owns_catalog = True
            app.state.assistant_owns_service = True
            app.state.assistant_owns_knowledge = True
            assert client.get("/health").status_code == 200

    assert vlm_provider.closed is True
    assert vlm_catalog.closed is True
    assert llm_provider.closed is True
    assert knowledge.closed is True
