"""Testy Warstwy B: teksty rekordów, wyszukiwanie top-K, premia BOM, zapis atomowy."""

import fcntl
import os

import numpy as np
import pytest

from app.core.knowledge_index.documents import (
    CHUNK_CHARS,
    component_document,
    device_document,
    instruction_documents,
    split_chunks,
)
from app.core.knowledge_index.vector_index import VectorIndex, file_lock, try_build_lock


def test_component_and_device_documents() -> None:
    doc = component_document(
        {
            "id": 7,
            "part_number": "NE555",
            "name": "ne555",
            "category": "timer",
            "manufacturer": "TI",
            "description": "Precyzyjny\n timer",
        }
    )
    assert doc.key == "component:7"
    assert doc.text == "NE555 · timer · TI · Precyzyjny timer"

    dev = device_document(
        {"id": 3, "manufacturer": "Pine64", "model": "PinePhone", "category": "smartfon"},
        ["PinePhone CE"],
        ["Bateria", "Bateria", "Modem"],
    )
    assert dev.key == "device:3"
    assert dev.text == "Pine64 PinePhone · smartfon · PinePhone CE · podzespoły: Bateria, Modem"


def test_instruction_chunks_with_overlap() -> None:
    words = " ".join(f"słowo{i}" for i in range(300))
    chunks = split_chunks(words)
    assert len(chunks) > 1
    assert all(len(c) <= CHUNK_CHARS for c in chunks)
    # Nakładka: koniec fragmentu powtarza się na początku następnego.
    assert chunks[0].split()[-1] in chunks[1]

    docs = instruction_documents({"id": 9, "title": "Wzmacniacz", "content": words})
    assert [d.key for d in docs] == [f"instruction:9:{n}" for n in range(len(chunks))]
    assert all(d.text.startswith("Wzmacniacz · ") for d in docs)
    assert instruction_documents({"id": 1, "title": "Krótka", "content": "Treść"})[0].text == (
        "Krótka · Treść"
    )


def _vec(*values: float) -> np.ndarray:
    v = np.asarray(values, dtype=np.float32)
    return v / np.linalg.norm(v)


def _index() -> VectorIndex:
    index = VectorIndex("m")
    index.upsert(
        [
            ("component:1", "component", 1),
            ("component:2", "component", 2),
            ("device:5", "device", 5),
            ("instruction:9:0", "instruction", 9),
            ("instruction:9:1", "instruction", 9),
        ],
        np.vstack(
            [_vec(1, 0, 0), _vec(0.96, 0.28, 0), _vec(0, 1, 0), _vec(0.6, 0.8, 0), _vec(0.9, 0.1, 0.1)]
        ),
    )
    return index


def test_search_threshold_types_and_chunk_dedupe() -> None:
    index = _index()
    hits = index.search(_vec(1, 0, 0), top_k=10, min_similarity=0.5, linked_bonus=0.0)
    assert [(h.item_type, h.item_id) for h in hits] == [
        ("component", 1),
        ("instruction", 9),
        ("component", 2),
    ]
    # Najlepszy fragment instrukcji reprezentuje rekord.
    assert hits[1].key == "instruction:9:1"

    only_devices = index.search(_vec(1, 0, 0), top_k=10, min_similarity=0.5, types=["device"])
    assert only_devices == []
    assert index.search(_vec(0, 0, 1), top_k=10, min_similarity=0.5) == []
    assert len(index.search(_vec(1, 0, 0), top_k=1, min_similarity=0.0)) == 1


def test_linked_bonus_reorders_but_does_not_lower_threshold() -> None:
    index = _index()
    index.refresh_linked(lambda t, i: (t, i) == ("component", 2))
    hits = index.search(_vec(1, 0, 0), top_k=2, min_similarity=0.5, linked_bonus=0.05)
    assert [h.item_id for h in hits] == [2, 1]
    assert hits[0].score == pytest.approx(hits[0].similarity + 0.05)

    # Premia nie wpuszcza rekordu poniżej progu podobieństwa.
    index.refresh_linked(lambda t, i: t == "device")
    assert index.search(_vec(1, 0, 0), top_k=10, min_similarity=0.5, types=["device"]) == []


def test_upsert_is_idempotent_and_remove_drops_all_chunks() -> None:
    index = _index()
    index.upsert([("component:1", "component", 1)], _vec(0, 1, 0).reshape(1, -1))
    assert len(index) == 5
    assert index.search(_vec(0, 1, 0), top_k=1, min_similarity=0.9)[0].item_id in (1, 5)
    assert index.remove_records([("instruction", 9)]) == 2
    assert index.record_count() == {"component": 2, "device": 1, "instruction": 0}
    with pytest.raises(ValueError):
        index.upsert([("device:6", "device", 6)], np.ones((1, 4), dtype=np.float32))


def test_save_and_load_roundtrip_and_model_check(tmp_path) -> None:
    path = tmp_path / "sub" / "rag.npz"
    index = _index()
    index.watermarks = {"components": "2026-12-05T12:00:00"}
    index.save(path)
    assert path.exists()
    assert not (tmp_path / "sub" / "rag.npz.tmp").exists()

    loaded = VectorIndex.load(path, expected_model="m")
    assert loaded is not None
    assert loaded.keys == index.keys
    assert loaded.watermarks == index.watermarks
    assert loaded._vectors.dtype == np.float16
    a = index.search(_vec(1, 0, 0), top_k=3, min_similarity=0.0)
    b = loaded.search(_vec(1, 0, 0), top_k=3, min_similarity=0.0)
    assert [h.key for h in a] == [h.key for h in b]

    assert VectorIndex.load(path, expected_model="inny-model") is None
    assert VectorIndex.load(tmp_path / "brak.npz") is None
    (tmp_path / "zly.npz").write_bytes(b"to nie jest npz")
    assert VectorIndex.load(tmp_path / "zly.npz") is None


def test_save_replaces_file_atomically(tmp_path, monkeypatch) -> None:
    path = tmp_path / "rag.npz"
    _index().save(path)
    before = path.read_bytes()

    def broken_replace(src, dst):
        raise OSError("dysk pełny")

    monkeypatch.setattr(os, "replace", broken_replace)
    with pytest.raises(OSError):
        VectorIndex("m").save(path)
    assert path.read_bytes() == before  # stary plik nienaruszony


def test_file_locks(tmp_path) -> None:
    path = tmp_path / "rag.npz"
    with try_build_lock(path) as first:
        assert first is True
        with try_build_lock(path) as second:
            assert second is False
    with try_build_lock(path) as again:
        assert again is True

    with file_lock(path, exclusive=True):
        with open(str(path) + ".lock") as fh:
            with pytest.raises(BlockingIOError):
                fcntl.flock(fh.fileno(), fcntl.LOCK_SH | fcntl.LOCK_NB)
