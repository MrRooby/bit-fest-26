"""Testy wyszukiwania hybrydowego (Warstwa A + B) w asystencie i degradacji do Warstwy A."""

from contextlib import asynccontextmanager
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from rag_fakes import FakeEmbedder, FakeSource, rag_settings

from app.core.knowledge_index.indexer import KnowledgeIndex
from app.modules.assistant import router as assistant_router_module
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.indexed_knowledge import (
    IndexedInventoryKnowledgeLookup,
    IndexedKnowledgeLookup,
    build_semantic_query,
    create_indexed_lookup,
)
from app.modules.assistant.knowledge import (
    ComponentInfo,
    DeviceComponentInfo,
    DeviceInfo,
    HybridKnowledgeLookup,
    InMemoryKnowledgeLookup,
    InstructionInfo,
)
from app.modules.assistant.mariadb_knowledge import MariaDBKnowledgeLookup
from app.modules.assistant.router import router, setup_assistant, shutdown_assistant
from app.modules.assistant.schemas import AskRequest, ChatTurn, ScanContext, ScanDetectedItem, LLMResult
from app.modules.assistant.service import AssistantService

COMPONENTS: list[dict[str, Any]] = [
    {"id": 1, "part_number": "NE555", "name": "Timer NE555", "category": "timer"},
    {"id": 2, "part_number": "RP2040", "name": "Mikrokontroler RP2040", "category": "mikrokontroler"},
    {
        "id": 3,
        "part_number": "CP_100uF",
        "name": "Electrolytic capacitor 100uF 25V",
        "description": "Keywords: capacitor electrolytic polarized",
        "source": "kicad",
    },
    {"id": 4, "part_number": "ATmega328P", "name": "Mikrokontroler ATmega328P"},
    {"id": 5, "part_number": "TDA2030A", "name": "Wzmacniacz audio TDA2030A"},
]
DEVICE = {"id": 10, "manufacturer": "Pine64", "model": "PinePhone", "category": "smartfon"}
INSTRUCTIONS: list[dict[str, Any]] = [
    {"id": 100, "title": "Makropad USB", "content": "Klawiatura makr z silnikiem wibracyjnym.", "components": [2]},
    {"id": 101, "title": "Wzmacniacz z TDA2030A", "content": "Wzmacniacz audio 14 W.", "components": [5]},
]


class SpyKnowledge(InMemoryKnowledgeLookup):
    """Bazowy lookup w pamięci, który zapisuje wywołania wyszukiwania SQL-owego."""

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self.search_calls: list[tuple[str, tuple[str, ...]]] = []
        self.closed = False

    async def search_components(self, terms, limit, *, stems=(), categories=()):
        self.search_calls.append(("components", tuple(terms)))
        return await super().search_components(terms, limit, stems=stems, categories=categories)

    async def search_devices(self, terms, limit, *, text="", stems=()):
        self.search_calls.append(("devices", tuple(terms)))
        return await super().search_devices(terms, limit, text=text, stems=stems)

    async def aclose(self) -> None:
        self.closed = True


def _source() -> FakeSource:
    src = FakeSource()
    for c in COMPONENTS:
        src.component(**c)
    src.device(**DEVICE)
    src.trade_name(10, "PinePhone CE")
    src.bom(10, 2)
    for i in INSTRUCTIONS:
        src.instruction(i["id"], i["title"], i["content"])
        for cid in i["components"]:
            src.instruction_component(i["id"], cid)
    return src


def _base() -> SpyKnowledge:
    comps = {
        c["id"]: ComponentInfo(**{k: v for k, v in c.items() if k != "source"}) for c in COMPONENTS
    }
    device = DeviceInfo(
        **DEVICE,
        trade_names=["PinePhone CE"],
        components=[DeviceComponentInfo(component=comps[2])],
    )
    instructions = [
        InstructionInfo(id=i["id"], title=i["title"], content=i["content"], component_ids=i["components"])
        for i in INSTRUCTIONS
    ]
    return SpyKnowledge(
        components=list(comps.values()),
        devices=[device],
        instructions=instructions,
        users={"kamil": 7},
    )


async def _lookup(tmp_path, *, rag: bool = True, fail: bool = False, load: bool = True):
    embedder = FakeEmbedder(fail=fail) if rag else None
    index = KnowledgeIndex(rag_settings(tmp_path, rag_enabled=rag), _source(), embedder)
    if load:
        await index.load_symbolic()
        if rag and not fail:
            await index.load_or_build_vectors()
    base = _base()
    return create_indexed_lookup(base, index), base, index, embedder


async def _hybrid(lookup: IndexedKnowledgeLookup, question: str, history: str | None = None):
    return await lookup.hybrid_search(
        question, history_question=history, max_components=5, max_devices=3, max_instructions=3
    )


# --- Wyszukiwanie hybrydowe --------------------------------------------------------------


async def test_polish_question_finds_english_record(tmp_path) -> None:
    lookup, base, _, _ = await _lookup(tmp_path)
    result = await _hybrid(lookup, "Czym zastąpić kondensator 100 µF?")
    assert [c.id for c in result.components] == [3]
    assert result.devices == [] and result.instructions == []
    assert base.search_calls == []  # bez SQL-owego LIKE / REGEXP


async def test_part_number_hits_go_before_semantic_hits(tmp_path) -> None:
    lookup, _, _, _ = await _lookup(tmp_path)
    result = await _hybrid(lookup, "Do czego przyda się ATMEGA328P-PU?")
    ids = [c.id for c in result.components]
    assert ids[0] == 4  # Warstwa A (sufiks obudowy) przed semantycznymi
    assert 2 in ids


async def test_relation_expansion_adds_linked_instructions_and_devices(tmp_path) -> None:
    lookup, _, _, _ = await _lookup(tmp_path)
    result = await _hybrid(lookup, "Do czego nada się RP2040?")
    assert result.components[0].id == 2
    assert [i.id for i in result.instructions] == [100]  # przez instruction_components
    assert [d.id for d in result.devices] == [10]
    assert result.devices[0].components[0].component.id == 2


async def test_nothing_above_threshold_gives_empty_context(tmp_path) -> None:
    lookup, base, _, _ = await _lookup(tmp_path)
    result = await _hybrid(lookup, "Co wartościowego jest w starej drukarce?")
    assert result is not None
    assert (result.components, result.devices, result.instructions) == ([], [], [])

    service = AssistantService(_assistant_settings(), _Provider(), lookup)
    context = await service.lookup(AskRequest(question="Co wartościowego jest w drukarce?"), [])
    assert context.is_empty
    assert base.search_calls == []  # brak dosypywania przypadkowych rekordów z LIKE


async def test_short_follow_up_uses_previous_question(tmp_path) -> None:
    lookup, _, _, embedder = await _lookup(tmp_path)
    result = await _hybrid(lookup, "a jak go wylutować?", history="Mam kondensator elektrolityczny")
    assert [c.id for c in result.components] == [3]
    assert embedder.calls[-1] == ("query", ["Mam kondensator elektrolityczny\na jak go wylutować?"])

    assert build_semantic_query("  pytanie  ", None) == "pytanie"
    long_question = "Jakie podzespoły z płyty głównej laptopa nadają się do ponownego użycia w projektach?"
    assert build_semantic_query(long_question, "poprzednie") == long_question


async def test_service_end_to_end_with_sources(tmp_path) -> None:
    lookup, _, _, _ = await _lookup(tmp_path)
    provider = _Provider()
    service = AssistantService(_assistant_settings(), provider, lookup)
    response = await service.ask(
        AskRequest(
            question="Czym zastąpić kondensator 100 µF?",
            component_id=1,
            history=[
                ChatTurn(role="user", content="Cześć"),
                ChatTurn(role="assistant", content="Kwa, w czym pomóc?"),
            ],
        )
    )
    assert response.sources == []
    prompt = provider.calls[0][-1]["content"]
    assert "[Komponent #1]" in prompt
    assert "[Komponent #3]" in prompt
    assert "CP_100uF" in prompt


async def test_hybrid_lookup_fetches_matched_scan_component_ids(tmp_path) -> None:
    lookup, _, _, _ = await _lookup(tmp_path)
    provider = _Provider()
    service = AssistantService(_assistant_settings(), provider, lookup)
    response = await service.ask(
        AskRequest(
            question="Co warto stąd wylutować?",
            scan_context=ScanContext(
                scan_type="pcb",
                detected_items=[
                    ScanDetectedItem(name="Mikrokontroler RP2040", component_id=2, origin="detected")
                ],
            ),
        )
    )
    assert response.sources == []
    prompt = provider.calls[0][-1]["content"]
    assert "[Komponent #2] RP2040" in prompt
    assert "[Instrukcja #100]" in prompt


# --- Degradacja --------------------------------------------------------------------------


async def test_rag_disabled_falls_back_to_symbolic_layer(tmp_path) -> None:
    lookup, base, index, _ = await _lookup(tmp_path, rag=False)
    assert index.semantic_enabled is False
    assert await _hybrid(lookup, "NE555?") is None

    service = AssistantService(_assistant_settings(), _Provider(), lookup)
    context = await service.lookup(AskRequest(question="Czym zastąpić NE-555?"), [])
    assert [c.id for c in context.components] == [1]
    # Numer części rozwiązuje Warstwa A; do SQL trafiają wyłącznie słowa ogólne bez terminów.
    assert all(terms == () for _, terms in base.search_calls)


async def test_embedding_failure_degrades_to_classic_path(tmp_path) -> None:
    lookup, _, index, embedder = await _lookup(tmp_path)
    embedder.fail = True
    assert index.semantic_ready is True
    assert await _hybrid(lookup, "kondensator") is None

    service = AssistantService(_assistant_settings(), _Provider(), lookup)
    context = await service.lookup(AskRequest(question="Do czego TDA2030A?"), [])
    assert [c.id for c in context.components] == [5]
    assert [i.id for i in context.instructions] == [101]


async def test_symbolic_layer_not_ready_delegates_to_base(tmp_path) -> None:
    lookup, base, index, _ = await _lookup(tmp_path, load=False)
    assert index.symbolic_ready is False
    found = await lookup.search_components(["NE555"], 5)
    assert [c.id for c in found] == [1]
    assert base.search_calls == [("components", ("NE555",))]
    devices = await lookup.search_devices([], 3, text="Rozbieram PinePhone")
    assert [d.id for d in devices] == [10]


async def test_adapter_delegates_inventory_and_satisfies_protocols(tmp_path) -> None:
    lookup, base, _, _ = await _lookup(tmp_path)
    assert isinstance(lookup, IndexedInventoryKnowledgeLookup)
    assert isinstance(lookup, HybridKnowledgeLookup)
    assert await lookup.resolve_user_id("Kamil") == 7
    assert (await lookup.get_component(2)).part_number == "RP2040"
    assert [i.id for i in await lookup.get_instructions_by_ids([101, 999, 100])] == [101, 100]

    class NoInventory:
        async def get_components_by_ids(self, ids): return []
        async def get_devices_by_ids(self, ids): return []
        async def get_instructions_by_ids(self, ids): return []

    plain = create_indexed_lookup(NoInventory(), lookup.knowledge_index)
    assert type(plain) is IndexedKnowledgeLookup
    with pytest.raises(TypeError):
        IndexedKnowledgeLookup(object(), lookup.knowledge_index)

    await lookup.aclose()
    assert base.closed is True


# --- Status i spięcie w routerze ---------------------------------------------------------


async def test_status_reports_knowledge_index(tmp_path) -> None:
    lookup, _, _, _ = await _lookup(tmp_path)
    status = AssistantService(_assistant_settings(), _Provider(), lookup).status()
    assert status.knowledge_index is not None
    assert status.knowledge_index.semantic_ready is True
    assert status.knowledge_index.components == 5
    plain = AssistantService(_assistant_settings(), _Provider(), _base()).status()
    assert plain.knowledge_index is None


async def test_setup_assistant_builds_shared_index_and_closes_it(tmp_path, monkeypatch) -> None:
    base = _base()
    base.get_pool = lambda: None  # type: ignore[attr-defined]
    monkeypatch.setattr(MariaDBKnowledgeLookup, "from_url", classmethod(lambda cls, dsn: base))
    embedder = FakeEmbedder()
    created: list[KnowledgeIndex] = []

    def fake_create(lookup, settings=None):
        index = KnowledgeIndex(rag_settings(tmp_path), _source(), embedder)
        created.append(index)
        return index

    monkeypatch.setattr(assistant_router_module, "create_knowledge_index", fake_create)
    app = FastAPI()
    setup_assistant(app, settings=_assistant_settings(database_url="mysql://u:p@db:3306/e"))
    assert app.state.knowledge_index is created[0]
    assert isinstance(app.state.assistant_knowledge, IndexedInventoryKnowledgeLookup)

    await shutdown_assistant(app)
    assert embedder.closed is True
    assert base.closed is True
    assert app.state.knowledge_index is None


async def test_setup_assistant_reuses_index_from_app_state(tmp_path, monkeypatch) -> None:
    base = _base()
    base.get_pool = lambda: None  # type: ignore[attr-defined]
    monkeypatch.setattr(MariaDBKnowledgeLookup, "from_url", classmethod(lambda cls, dsn: base))
    shared = KnowledgeIndex(rag_settings(tmp_path, rag_enabled=False), _source())
    app = FastAPI()
    app.state.knowledge_index = shared
    setup_assistant(app, settings=_assistant_settings(database_url="mysql://u:p@db:3306/e"))
    assert app.state.assistant_knowledge.knowledge_index is shared
    await shutdown_assistant(app)
    # Cudzy indeks (np. z main.py) nie jest zamykany przez moduł asystenta.
    assert app.state.knowledge_index is shared


def test_status_endpoint_includes_index_only_when_present(tmp_path) -> None:
    import asyncio

    lookup, _, _, _ = asyncio.run(_lookup(tmp_path))
    service = AssistantService(_assistant_settings(), _Provider(), lookup)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        setup_assistant(app, service=service)
        yield

    app = FastAPI(lifespan=lifespan)
    app.include_router(router)
    with TestClient(app) as client:
        body = client.get("/api/assistant/status").json()
    assert body["knowledge_index"]["semantic_ready"] is True
    assert body["knowledge_index"]["embedding_model"] == "fake-embed"


# --- Pomocnicze --------------------------------------------------------------------------


class _Provider:
    def __init__(self) -> None:
        self.calls: list[list[dict[str, Any]]] = []

    async def complete(self, messages):
        self.calls.append(messages)
        return LLMResult(answer="Kwa.", model="fake-llm")

    async def aclose(self) -> None:
        return None


def _assistant_settings(**overrides: Any) -> AssistantSettings:
    base = AssistantSettings(_env_file=None, assistant_enabled=True, llm_api_key="nvapi-test")
    return base.model_copy(update=overrides)
