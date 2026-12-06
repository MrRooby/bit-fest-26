"""Testy indexera: pełne ładowanie, delta po `updated_at >= znacznik - 2 s`, relacje,
usuwanie, przyrostowa Warstwa B i przebudowa po zmianie modelu."""

import asyncio
from datetime import timedelta

import pytest
from rag_fakes import T0, FakeEmbedder, FakeSource, rag_settings

from app.core.knowledge_index.indexer import KnowledgeIndex
from app.core.knowledge_index.vector_index import VectorIndex, try_build_lock


def _source() -> FakeSource:
    src = FakeSource()
    src.component(1, "NE555", "Timer 555", category="timer")
    src.component(2, "RP2040", "Mikrokontroler RP2040", category="mikrokontroler")
    src.component(3, "C100U", "Electrolytic capacitor 100uF", source="kicad")
    src.device(10, "Pine64", "PinePhone", category="smartfon")
    src.trade_name(10, "PinePhone CE")
    src.bom(10, 2)
    src.instruction(100, "Migacz na NE555", "Prosty generator z timerem 555.")
    src.instruction_component(100, 1)
    return src


async def test_full_symbolic_load_and_status(tmp_path) -> None:
    index = KnowledgeIndex(rag_settings(tmp_path, rag_enabled=False), _source())
    assert index.symbolic_ready is False
    await index.load_symbolic()

    status = index.status()
    assert status.symbolic_ready is True
    assert (status.components, status.devices, status.instructions) == (3, 1, 1)
    assert status.semantic_enabled is False and status.semantic_ready is False
    assert index.symbolic.find_device_match(None, "PinePhone CE").device_id == 10
    assert index.symbolic.get_device_bom(10)[0].component_id == 2
    assert index.symbolic.instructions_using([1]) == [100]
    assert index._watermarks["components"] == T0


async def test_delta_uses_watermark_minus_two_seconds(tmp_path) -> None:
    src = _source()
    index = KnowledgeIndex(rag_settings(tmp_path, rag_enabled=False), src)
    await index.load_symbolic()

    # Rekord zapisany w tej samej sekundzie co znacznik (np. po odczycie) też wchodzi.
    src.component(4, "LM7805", "Stabilizator", updated_at=T0)
    src.queries.clear()
    await index.refresh_symbolic()
    assert ("components", T0 - timedelta(seconds=2)) in src.queries
    assert index.symbolic.find_component_match("LM7805").component_id == 4

    # Ponowne odświeżenie bez zmian jest idempotentne.
    await index.refresh_symbolic()
    assert index.symbolic.stats().components == 4


async def test_delta_updates_deletes_and_relations(tmp_path) -> None:
    src = _source()
    index = KnowledgeIndex(rag_settings(tmp_path, rag_enabled=False), src)
    await index.load_symbolic()

    src.tick(10)
    src.component(1, "NE556", "Podwójny timer")  # zmiana oznaczenia
    src.delete("components", id=3)
    src.trade_name(10, "PinePhone Beta Edition")  # nowa nazwa handlowa
    src.delete("device_trade_names", device_id=10, trade_name="PinePhone CE")
    src.bom(10, 1, quantity=2)  # nowe powiązanie BOM
    src.device(11, "Raspberry Pi", "Pico")
    src.bom(11, 2)
    src.delete("instruction_components", instruction_id=100, component_id=1)
    await index.refresh_symbolic()

    sym = index.symbolic
    assert sym.find_component_match("NE555") is None
    assert sym.find_component_match("NE556").component_id == 1
    assert sym.find_component_match("C100U") is None
    assert sym.find_device_match(None, "PinePhone Beta Edition").device_id == 10
    assert sym.find_device_match(None, "PinePhone CE").match_type == "contained_name"
    assert [(e.component_id, e.quantity) for e in sym.get_device_bom(10)] == [(1, 2), (2, 1)]
    # Przy równym pokryciu wyżej urządzenie, którego BOM jest pokryty w większej części.
    assert [o.device_id for o in sym.find_devices_by_components([2], min_overlap=1)] == [11, 10]
    assert sym.instructions_using([1]) == []

    src.tick(10)
    src.delete("devices", id=10)
    src.delete("instructions", id=100)
    await index.refresh_symbolic()
    assert sym.find_device_match(None, "PinePhone") is None
    assert [o.device_id for o in sym.find_devices_by_components([2], min_overlap=1)] == [11]
    assert sym.has_instruction(100) is False


async def test_vector_build_save_and_incremental_refresh(tmp_path) -> None:
    src = _source()
    embedder = FakeEmbedder()
    settings = rag_settings(tmp_path)
    index = KnowledgeIndex(settings, src, embedder)
    await index.load_symbolic()
    await index.load_or_build_vectors()

    assert index.semantic_ready is True
    assert index.vectors.record_count() == {"component": 3, "device": 1, "instruction": 1}
    assert (tmp_path / "rag_index.npz").exists()
    built = len(embedder.embedded_documents)
    assert built == 5

    # Bez zmian w bazie: nic nie jest liczone ponownie.
    embedder.calls.clear()
    await index.refresh()
    assert embedder.embedded_documents == []

    # Zmiana nazwy handlowej i BOM-u przelicza tylko wektor urządzenia.
    src.tick(5)
    src.trade_name(10, "Telefon PinePhone Beta")
    await index.refresh()
    assert len(embedder.embedded_documents) == 1
    assert "Telefon PinePhone Beta" in embedder.embedded_documents[0]

    # Zmiana nazwy komponentu przelicza komponent i urządzenia z nim w BOM-ie.
    embedder.calls.clear()
    src.tick(5)
    src.component(2, "RP2040", "Microcontroller RP2040 dual-core")
    await index.refresh()
    assert sorted(t.split(" · ")[0] for t in embedder.embedded_documents) == [
        "Pine64 PinePhone",
        "RP2040",
    ]

    # Usunięcie rekordu usuwa jego wektor; zapis trafia do pliku razem ze znacznikami.
    src.tick(5)
    src.delete("components", id=3)
    await index.refresh()
    assert index.vectors.record_count()["component"] == 2
    reloaded = VectorIndex.load(settings.rag_index_path, expected_model="fake-embed")
    assert reloaded is not None and reloaded.record_count()["component"] == 2
    assert reloaded.watermarks["components"] == src.now.isoformat()


async def test_restart_loads_file_and_catches_up_changes(tmp_path) -> None:
    src = _source()
    settings = rag_settings(tmp_path)
    first = KnowledgeIndex(settings, src, FakeEmbedder())
    await first.load_symbolic()
    await first.load_or_build_vectors()

    # Zmiana w bazie, gdy backend nie działał.
    src.tick(60)
    src.instruction(101, "Wzmacniacz audio", "Wzmacniacz z TDA2030A.")

    embedder = FakeEmbedder()
    second = KnowledgeIndex(settings, src, embedder)
    await second.load_symbolic()
    await second.load_or_build_vectors()
    assert second.vectors.record_count()["instruction"] == 2
    assert embedder.embedded_documents == ["Wzmacniacz audio · Wzmacniacz z TDA2030A."]


async def test_model_change_triggers_full_rebuild(tmp_path) -> None:
    src = _source()
    settings = rag_settings(tmp_path)
    old = KnowledgeIndex(settings, src, FakeEmbedder("model-a"))
    await old.load_symbolic()
    await old.load_or_build_vectors()

    embedder = FakeEmbedder("model-b")
    new = KnowledgeIndex(settings, src, embedder)
    await new.load_symbolic()
    await new.load_or_build_vectors()
    assert len(embedder.embedded_documents) == 5
    assert VectorIndex.load(settings.rag_index_path, expected_model="model-b") is not None


async def test_build_skipped_when_another_worker_holds_lock(tmp_path) -> None:
    settings = rag_settings(tmp_path)
    index = KnowledgeIndex(settings, _source(), FakeEmbedder())
    await index.load_symbolic()
    with try_build_lock(settings.rag_index_path):
        await index.load_or_build_vectors()
    assert index.vectors is None and index.semantic_ready is False


async def test_semantic_search_skips_records_deleted_after_last_vector_refresh(tmp_path) -> None:
    src = _source()
    index = KnowledgeIndex(rag_settings(tmp_path), src, FakeEmbedder())
    await index.load_symbolic()
    await index.load_or_build_vectors()
    assert [h.item_id for h in await index.semantic_search("kondensator", types=["component"])] == [3]

    src.tick(5)
    src.delete("components", id=3)
    await index.refresh_symbolic()  # Warstwa A już wie, Warstwa B jeszcze nie
    assert await index.semantic_search("kondensator", types=["component"]) == []


async def test_background_task_starts_loads_and_closes(tmp_path) -> None:
    embedder = FakeEmbedder()
    index = KnowledgeIndex(rag_settings(tmp_path, rag_refresh_seconds=0.01), _source(), embedder)
    index.start()
    for _ in range(100):
        if index.semantic_ready:
            break
        await asyncio.sleep(0.01)
    assert index.symbolic_ready and index.semantic_ready
    await index.aclose()
    assert embedder.closed is True


async def test_background_task_retries_when_database_is_down(tmp_path, monkeypatch) -> None:
    src = _source()
    calls = {"n": 0}
    original = src.fetch_changes

    async def flaky(table, since):
        calls["n"] += 1
        if calls["n"] == 1:
            raise ConnectionError("baza nie wstała")
        return await original(table, since)

    monkeypatch.setattr(src, "fetch_changes", flaky)
    index = KnowledgeIndex(rag_settings(tmp_path, rag_enabled=False, rag_refresh_seconds=0.01), src)
    index.start()
    for _ in range(100):
        if index.symbolic_ready:
            break
        await asyncio.sleep(0.01)
    assert index.symbolic_ready is True
    await index.aclose()


@pytest.mark.parametrize("enabled", [False, True])
async def test_vector_layer_failure_keeps_symbolic_layer(tmp_path, enabled) -> None:
    embedder = FakeEmbedder(fail=True) if enabled else None
    index = KnowledgeIndex(rag_settings(tmp_path, rag_enabled=enabled), _source(), embedder)
    await index.load_symbolic()
    if enabled:
        with pytest.raises(Exception):
            await index.load_or_build_vectors()
    await index.refresh()  # błąd Warstwy B nie przerywa odświeżania Warstwy A
    assert index.symbolic_ready is True
    assert index.semantic_ready is False
    assert await index.semantic_search("kondensator") == []


async def test_second_change_in_the_same_second_is_not_lost(tmp_path) -> None:
    src = _source()
    embedder = FakeEmbedder()
    index = KnowledgeIndex(rag_settings(tmp_path), src, embedder)
    await index.load_symbolic()
    await index.load_or_build_vectors()

    src.tick(5)
    src.component(1, "NE555", "Timer v1")
    await index.refresh()
    # Druga zmiana w tej samej sekundzie: `updated_at` się nie zmienia (DATETIME 1 s).
    src.component(1, "NE555", "Timer v2 generator")
    embedder.calls.clear()
    await index.refresh()
    assert embedder.embedded_documents == ["NE555 · Timer v2 generator"]

    # Kolejne odświeżenie w oknie nakładki nie liczy embeddingu ponownie.
    embedder.calls.clear()
    await index.refresh()
    assert embedder.embedded_documents == []
