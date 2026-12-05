"""Testy routera HTTP i cyklu życia modułu asystenta Q&A na minimalnym FastAPI."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.testclient import TestClient
import pytest

from app.modules.assistant.ai.base import (
    LLMBusyError,
    LLMModelGoneError,
    LLMResponseError,
    LLMTimeoutError,
    LLMUpstreamError,
)
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import (
    BuildableProjectInfo,
    ComponentInfo,
    InMemoryKnowledgeLookup,
    InstructionInfo,
    MissingComponentInfo,
    UserInventoryItemInfo,
    UserInventorySummary,
)
from app.modules.assistant.mariadb_knowledge import MariaDBKnowledgeLookup
from app.modules.assistant.router import (
    router as assistant_router,
    setup_assistant,
    shutdown_assistant,
)
from app.modules.assistant.schemas import LLMResult
from app.modules.assistant.service import AssistantService, KnowledgeContext


@pytest.fixture(autouse=True)
def _without_local_env_file(monkeypatch, tmp_path) -> None:
    monkeypatch.chdir(tmp_path)


class FakeProvider:
    def __init__(self, answer: str = "NE555 to timer.", error: Exception | None = None) -> None:
        self.answer = answer
        self.error = error
        self.calls: list[list[dict[str, Any]]] = []
        self.closed = False

    async def complete(self, messages: list[dict[str, Any]]) -> LLMResult:
        self.calls.append(messages)
        if self.error:
            raise self.error
        return LLMResult(answer=self.answer, model="fake-model")

    async def aclose(self) -> None:
        self.closed = True


def _settings(**overrides: Any) -> AssistantSettings:
    base = AssistantSettings(_env_file=None, assistant_enabled=True, llm_api_key="nvapi-test")
    return base.model_copy(update=overrides)


def _kb(
    *,
    users: dict[str, int] | None = None,
    inventory_by_user: dict[int, UserInventorySummary] | None = None,
    instructions: list[InstructionInfo] | None = None,
) -> InMemoryKnowledgeLookup:
    return InMemoryKnowledgeLookup(
        components=[ComponentInfo(id=1, part_number="NE555", name="Timer")],
        instructions=instructions or [],
        users=users,
        inventory_by_user=inventory_by_user,
    )


def _service(
    provider: FakeProvider | None = None,
    knowledge: Any = None,
    **settings: Any,
) -> AssistantService:
    return AssistantService(
        _settings(**settings),
        provider if provider is not None else FakeProvider(),
        knowledge if knowledge is not None else _kb(),
    )


def _build_test_app(
    *,
    settings: AssistantSettings | None = None,
    knowledge: Any = None,
    service: AssistantService | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        setup_assistant(app, settings=settings, knowledge=knowledge, service=service)
        try:
            yield
        finally:
            await shutdown_assistant(app)

    application = FastAPI(lifespan=lifespan)

    @application.exception_handler(RequestValidationError)
    async def _validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> Response:
        if request.url.path.startswith("/api/assistant"):
            return JSONResponse(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                content={"error": "validation_error", "message": "Nieprawidłowe dane żądania."},
            )
        return await request_validation_exception_handler(request, exc)

    application.include_router(assistant_router)
    return application


# --- Podstawowe endpointy i błędy ---------------------------------------------------------


def test_status_reflects_enabled_and_disabled() -> None:
    with TestClient(_build_test_app(service=_service())) as client:
        resp = client.get("/api/assistant/status")
        assert resp.status_code == 200
        assert resp.json() == {
            "enabled": True,
            "provider_type": "cloud",
            "max_question_chars": 1000,
        }

    with TestClient(_build_test_app(settings=_settings(assistant_enabled=False))) as client:
        resp = client.get("/api/assistant/status")
        assert resp.status_code == 200
        assert resp.json()["enabled"] is False


def test_ask_returns_answer_and_sources() -> None:
    app = _build_test_app(service=_service())
    with TestClient(app) as client:
        resp = client.post("/api/assistant/ask", json={"question": "Do czego służy NE555?"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["answer"] == "NE555 to timer."
    assert body["model"] == "fake-model"
    assert body["sources"] == [
        {"type": "component", "id": 1, "title": "NE555 — Timer", "url": None}
    ]


def test_disabled_returns_503_and_does_not_consume_rate_limit() -> None:
    svc = _service(assistant_enabled=False, assistant_rate_limit_per_minute=1)
    app = _build_test_app(service=svc)
    with TestClient(app) as client:
        for _ in range(3):
            resp = client.post("/api/assistant/ask", json={"question": "Do czego NE555?"})
            assert resp.status_code == 503
            assert resp.json()["error"] == "assistant_disabled"
        assert app.state.assistant_rate_limiter == {}


def test_validation_errors_use_common_format() -> None:
    app = _build_test_app(service=_service(assistant_max_question_chars=100))
    with TestClient(app) as client:
        blank = client.post("/api/assistant/ask", json={"question": "   "})
        too_long = client.post("/api/assistant/ask", json={"question": "a" * 101})
        bad_history = client.post(
            "/api/assistant/ask",
            json={"question": "x?", "history": [{"role": "assistant", "content": "y"}]},
        )
    for resp in (blank, too_long, bad_history):
        assert resp.status_code == 422
        assert resp.json()["error"] == "validation_error"


def test_busy_timeout_and_upstream_errors() -> None:
    busy_app = _build_test_app(
        service=_service(FakeProvider(error=LLMBusyError("429", retry_after=7)))
    )
    with TestClient(busy_app) as client:
        busy = client.post("/api/assistant/ask", json={"question": "NE555?"})
    assert busy.status_code == 503
    assert busy.headers["Retry-After"] == "7"
    assert busy.json()["error"] == "assistant_busy"

    timeout_app = _build_test_app(
        service=_service(FakeProvider(error=LLMTimeoutError("timeout")))
    )
    with TestClient(timeout_app) as client:
        timeout = client.post("/api/assistant/ask", json={"question": "NE555?"})
    assert timeout.status_code == 504
    assert timeout.json()["error"] == "assistant_timeout"

    for exc in (
        LLMUpstreamError("HTTP 500 nvapi-secret-key", status_code=500),
        LLMModelGoneError("410 Gone", status_code=410),
        LLMResponseError("empty"),
    ):
        err_app = _build_test_app(service=_service(FakeProvider(error=exc)))
        with TestClient(err_app) as client:
            err = client.post("/api/assistant/ask", json={"question": "NE555?"})
        assert err.status_code == 502
        assert err.json()["error"] == "assistant_upstream_error"
        assert "nvapi-secret-key" not in err.json()["message"]


def test_rate_limiter_enforces_limit_and_can_be_disabled() -> None:
    limited_app = _build_test_app(service=_service(assistant_rate_limit_per_minute=2))
    with TestClient(limited_app) as client:
        for _ in range(2):
            ok = client.post("/api/assistant/ask", json={"question": "NE555?"})
            assert ok.status_code == 200
        blocked = client.post("/api/assistant/ask", json={"question": "NE555?"})
        assert blocked.status_code == 429
        assert blocked.json()["error"] == "rate_limited"
        assert int(blocked.headers["Retry-After"]) >= 1

    unlimited_app = _build_test_app(service=_service(assistant_rate_limit_per_minute=0))
    with TestClient(unlimited_app) as client:
        for _ in range(4):
            ok = client.post("/api/assistant/ask", json={"question": "NE555?"})
            assert ok.status_code == 200


# --- Kontekst zapasu użytkownika i projektów DIY (X-User) ---------------------------------


def test_include_inventory_requires_x_user_header() -> None:
    kb = _kb(users={"janek": 7})
    app = _build_test_app(service=_service(knowledge=kb))
    with TestClient(app) as client:
        missing = client.post(
            "/api/assistant/ask",
            json={"question": "Co mogę zbudować?", "include_inventory": True},
        )
        blank = client.post(
            "/api/assistant/ask",
            json={"question": "Co mogę zbudować?", "include_inventory": True},
            headers={"X-User": "   "},
        )
    for resp in (missing, blank):
        assert resp.status_code == 401
        assert resp.json()["error"] == "unauthorized"


def test_include_inventory_unknown_user_returns_404() -> None:
    kb = _kb(users={"janek": 7})
    app = _build_test_app(service=_service(knowledge=kb))
    with TestClient(app) as client:
        resp = client.post(
            "/api/assistant/ask",
            json={"question": "Co mogę zbudować?", "include_inventory": True},
            headers={"X-User": "nieznany"},
        )
    assert resp.status_code == 404
    assert resp.json()["error"] == "user_not_found"


def test_include_inventory_valid_user_injects_diy_context_and_deduplicates_sources() -> None:
    summary = UserInventorySummary(
        user_id=7,
        items=[
            UserInventoryItemInfo(
                part_number="NE555",
                name="Timer\nInjected",
                quantity=2,
                from_device="Radio\nUnitra",
            )
        ],
        buildable_100=[
            BuildableProjectInfo(
                instruction_id=100,
                title="Migacz LED",
                content="Prosty układ z timerem.",
            )
        ],
        almost_buildable=[
            BuildableProjectInfo(
                instruction_id=200,
                title="Syrena\nDIY",
                content="Generator dwutonowy.",
                missing_components=[
                    MissingComponentInfo(
                        component_id=3,
                        part_number="LM386",
                        name="Wzmacniacz",
                        required_qty=1,
                        owned_qty=0,
                        missing_qty=1,
                        public_holders_count=2,
                        active_listings_count=1,
                    )
                ],
            )
        ],
    )
    kb = _kb(
        users={"janek": 7},
        inventory_by_user={7: summary},
        instructions=[InstructionInfo(id=100, title="Migacz LED", content="...", component_ids=[1])],
    )
    provider = FakeProvider(answer="Możesz zbudować Migacz LED.")
    app = _build_test_app(service=_service(provider=provider, knowledge=kb))
    with TestClient(app) as client:
        resp = client.post(
            "/api/assistant/ask",
            json={"question": "Co zbuduję z NE555?", "include_inventory": True},
            headers={"X-User": "janek"},
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["answer"] == "Możesz zbudować Migacz LED."
    # Instrukcja #100 była zarówno w find_instructions, jak i w buildable_100 -> bez duplikatu.
    assert [(s["type"], s["id"]) for s in body["sources"]] == [
        ("component", 1),
        ("instruction", 100),
        ("instruction", 200),
    ]

    user_msg = provider.calls[0][-1]["content"]
    assert "[Zapas użytkownika]" in user_msg
    assert "NE555 — Timer Injected x2 (z: Radio Unitra)" in user_msg
    assert "[Projekty wykonalne w 100%]" in user_msg
    assert "[Projekty z brakiem 1–2 części]" in user_msg
    assert "[Instrukcja #200] Syrena DIY" in user_msg
    assert "brakuje 1 (masz 0/1)" in user_msg
    assert "publiczni posiadacze: 2" in user_msg
    assert "aktywne ogłoszenia: 1" in user_msg


def test_include_inventory_degrades_gracefully_on_db_errors() -> None:
    class _BrokenResolveKB(InMemoryKnowledgeLookup):
        async def resolve_user_id(self, username: str) -> int | None:
            raise RuntimeError("DB down")

    provider = FakeProvider(answer="Ogólna odpowiedź.")
    app = _build_test_app(service=_service(provider=provider, knowledge=_BrokenResolveKB()))
    with TestClient(app) as client:
        resp = client.post(
            "/api/assistant/ask",
            json={"question": "Co mogę zbudować?", "include_inventory": True},
            headers={"X-User": "janek"},
        )
    assert resp.status_code == 200
    assert resp.json()["answer"] == "Ogólna odpowiedź."

    class _BrokenSummaryKB(InMemoryKnowledgeLookup):
        async def get_user_inventory_summary(self, user_id: int, limit: int = 8):
            raise RuntimeError("Inventory query failed")

    kb2 = _BrokenSummaryKB(users={"janek": 7})
    app2 = _build_test_app(service=_service(provider=FakeProvider(answer="Nadal działa."), knowledge=kb2))
    with TestClient(app2) as client:
        resp2 = client.post(
            "/api/assistant/ask",
            json={"question": "Co mogę zbudować?", "include_inventory": True},
            headers={"X-User": "janek"},
        )
    assert resp2.status_code == 200
    assert resp2.json()["answer"] == "Nadal działa."


def test_knowledge_context_inventory_empty_and_budget() -> None:
    empty_inv = UserInventorySummary(user_id=1)
    ctx_empty = KnowledgeContext(inventory=empty_inv)
    assert ctx_empty.is_empty is True
    assert ctx_empty.build_prompt_and_sources() == (None, [])

    many_projects = [
        BuildableProjectInfo(
            instruction_id=idx,
            title=f"Projekt {idx}",
            content="X" * 400,
        )
        for idx in range(1, 25)
    ]
    ctx_big = KnowledgeContext(
        inventory=UserInventorySummary(user_id=1, buildable_100=many_projects)
    )
    text, sources = ctx_big.build_prompt_and_sources()
    assert text is not None
    assert len(text) <= 6000
    assert 0 < len(sources) < len(many_projects)


# --- Cykl życia setup_assistant / shutdown_assistant -------------------------------------


async def test_shutdown_assistant_closes_owned_resources_independently(monkeypatch) -> None:
    class _ClosingKnowledge(InMemoryKnowledgeLookup):
        def __init__(self) -> None:
            super().__init__()
            self.closed = False

        async def aclose(self) -> None:
            self.closed = True

    class _FailingService:
        def __init__(self) -> None:
            self.closed = False

        async def aclose(self) -> None:
            self.closed = True
            raise RuntimeError("Błąd zamykania serwisu")

    app = FastAPI()
    svc = _FailingService()
    kb = _ClosingKnowledge()
    app.state.assistant_service = svc
    app.state.assistant_owns_service = True
    app.state.assistant_knowledge = kb
    app.state.assistant_owns_knowledge = True

    with pytest.raises(RuntimeError, match="Błąd zamykania serwisu"):
        await shutdown_assistant(app)

    assert svc.closed is True
    assert kb.closed is True

    # Wstrzyknięty serwis i wiedza nie są zamykane.
    app2 = FastAPI()
    injected_provider = FakeProvider()
    injected_kb = _ClosingKnowledge()
    injected_svc = _service(provider=injected_provider, knowledge=injected_kb)
    setup_assistant(app2, service=injected_svc)
    await shutdown_assistant(app2)
    assert injected_provider.closed is False
    assert injected_kb.closed is False

    # setup_assistant z database_url tworzy i posiada MariaDBKnowledgeLookup.
    fake_db_kb = _ClosingKnowledge()
    monkeypatch.setattr(
        MariaDBKnowledgeLookup,
        "from_url",
        classmethod(lambda cls, dsn: fake_db_kb),
    )
    app3 = FastAPI()
    setup_assistant(
        app3,
        settings=_settings(database_url="mysql://user:pass@127.0.0.1:3306/electro"),
    )
    assert app3.state.assistant_owns_service is True
    assert app3.state.assistant_owns_knowledge is True
    assert app3.state.assistant_knowledge is fake_db_kb
    await shutdown_assistant(app3)
    assert fake_db_kb.closed is True
