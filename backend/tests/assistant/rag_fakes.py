"""Atrapy dla testów indeksu wiedzy: źródło danych w pamięci i deterministyczny embedder."""

from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

import numpy as np

from app.core.knowledge_index.config import KnowledgeIndexSettings
from app.core.knowledge_index.documents import (
    IndexDocument,
    component_document,
    device_document,
    instruction_documents,
)
from app.core.knowledge_index.embeddings import EmbeddingError, normalize_rows
from app.core.knowledge_index.source import TABLES

T0 = datetime(2026, 12, 5, 12, 0, 0)

# Pojęcia "rozumiane" przez atrapę embeddera: polskie i angielskie słowa w jednym wymiarze.
CONCEPTS: tuple[tuple[str, ...], ...] = (
    ("kondensator", "capacitor", "elektrolit"),
    ("timer", "555", "generator"),
    ("mikrokontroler", "microcontroller", "rp2040", "atmega"),
    ("smartfon", "telefon", "phone"),
    ("wzmacniacz", "amplifier", "audio"),
    ("stabilizator", "regulator", "lm78"),
    ("silnik", "motor", "stepper"),
)
_BIAS = 0.1


def concept_vector(text: str) -> np.ndarray:
    lowered = text.casefold()
    vec = np.zeros(len(CONCEPTS) + 1, dtype=np.float32)
    for i, words in enumerate(CONCEPTS):
        if any(w in lowered for w in words):
            vec[i] = 1.0
    vec[-1] = _BIAS
    return vec


class FakeEmbedder:
    """Embedder bez sieci: wektor = obecność pojęć z `CONCEPTS` (PL i EN w jednym wymiarze).

    Uwaga: dwa teksty bez żadnego pojęcia mają podobieństwo 1,0, więc każdy rekord testowy
    powinien zawierać co najmniej jedno pojęcie.
    """

    def __init__(self, model: str = "fake-embed", *, fail: bool = False) -> None:
        self._model = model
        self.fail = fail
        self.calls: list[tuple[str, list[str]]] = []
        self.closed = False

    @property
    def model(self) -> str:
        return self._model

    async def embed(self, texts: Sequence[str], *, kind: str) -> np.ndarray:
        self.calls.append((kind, list(texts)))
        if self.fail:
            raise EmbeddingError("serwer embeddingów niedostępny")
        return normalize_rows(np.vstack([concept_vector(t) for t in texts]))

    @property
    def embedded_documents(self) -> list[str]:
        return [t for kind, texts in self.calls if kind == "document" for t in texts]

    async def aclose(self) -> None:
        self.closed = True


class FakeSource:
    """Tabele w pamięci z `updated_at` / `deleted_at`, semantyka jak `MariaDBKnowledgeSource`."""

    def __init__(self) -> None:
        self.tables: dict[str, list[dict[str, Any]]] = {t: [] for t in TABLES}
        self.queries: list[tuple[str, datetime | None]] = []
        self.now = T0

    def tick(self, seconds: float = 1.0) -> datetime:
        self.now += timedelta(seconds=seconds)
        return self.now

    def _upsert(self, table: str, keys: tuple[str, ...], row: dict[str, Any]) -> None:
        row.setdefault("updated_at", self.now)
        row.setdefault("deleted_at", None)
        rows = self.tables[table]
        for i, existing in enumerate(rows):
            if all(existing[k] == row[k] for k in keys):
                rows[i] = {**existing, **row}
                return
        rows.append(row)

    def component(self, id: int, part_number: str, name: str = "", **extra: Any) -> None:
        row = {
            "id": id,
            "part_number": part_number,
            "name": name or part_number,
            "manufacturer": None,
            "category": None,
            "description": None,
            "source": "user",
            "trust_points": 0,
            **extra,
        }
        self._upsert("components", ("id",), row)

    def device(self, id: int, manufacturer: str, model: str, **extra: Any) -> None:
        row = {
            "id": id,
            "manufacturer": manufacturer,
            "model": model,
            "category": None,
            "description": None,
            "trust_points": 0,
            **extra,
        }
        self._upsert("devices", ("id",), row)

    def trade_name(self, device_id: int, trade_name: str, **extra: Any) -> None:
        self._upsert(
            "device_trade_names",
            ("device_id", "trade_name"),
            {"device_id": device_id, "trade_name": trade_name, **extra},
        )

    def bom(self, device_id: int, component_id: int, quantity: int = 1, **extra: Any) -> None:
        self._upsert(
            "device_components",
            ("device_id", "component_id"),
            {"device_id": device_id, "component_id": component_id, "quantity": quantity, **extra},
        )

    def instruction(self, id: int, title: str, content: str, **extra: Any) -> None:
        self._upsert("instructions", ("id",), {"id": id, "title": title, "content": content, **extra})

    def instruction_component(self, instruction_id: int, component_id: int, **extra: Any) -> None:
        self._upsert(
            "instruction_components",
            ("instruction_id", "component_id"),
            {"instruction_id": instruction_id, "component_id": component_id, **extra},
        )

    def delete(self, table: str, **match: Any) -> None:
        for row in self.tables[table]:
            if all(row[k] == v for k, v in match.items()):
                row["deleted_at"] = self.now
                row["updated_at"] = self.now

    # --- KnowledgeSource ----------------------------------------------------------------

    async def fetch_changes(self, table: str, since: datetime | None) -> list[dict[str, Any]]:
        self.queries.append((table, since))
        rows = self.tables[table]
        if since is None:
            return [dict(r) for r in rows if r["deleted_at"] is None]
        return [dict(r) for r in rows if r["updated_at"] >= since]

    def _active(self, table: str) -> list[dict[str, Any]]:
        return [r for r in self.tables[table] if r["deleted_at"] is None]

    async def fetch_device_relations(
        self, device_ids: Sequence[int]
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        wanted = set(device_ids)
        return (
            [dict(r) for r in self._active("device_trade_names") if r["device_id"] in wanted],
            [dict(r) for r in self._active("device_components") if r["device_id"] in wanted],
        )

    async def fetch_instruction_relations(
        self, instruction_ids: Sequence[int]
    ) -> list[dict[str, Any]]:
        wanted = set(instruction_ids)
        return [
            dict(r) for r in self._active("instruction_components") if r["instruction_id"] in wanted
        ]

    async def fetch_documents(self, item_type: str, ids: Sequence[int]) -> list[IndexDocument]:
        wanted = set(ids)
        docs: list[IndexDocument] = []
        if item_type == "component":
            docs = [component_document(r) for r in self._active("components") if r["id"] in wanted]
        elif item_type == "device":
            names = {r["id"]: r["name"] for r in self._active("components")}
            for r in self._active("devices"):
                if r["id"] not in wanted:
                    continue
                trade = [
                    t["trade_name"]
                    for t in self._active("device_trade_names")
                    if t["device_id"] == r["id"]
                ]
                parts = [
                    names[b["component_id"]]
                    for b in self._active("device_components")
                    if b["device_id"] == r["id"] and b["component_id"] in names
                ]
                docs.append(device_document(r, trade, parts))
        elif item_type == "instruction":
            for r in self._active("instructions"):
                if r["id"] in wanted:
                    docs += instruction_documents(r)
        return docs


def rag_settings(tmp_path, **overrides: Any) -> KnowledgeIndexSettings:
    values: dict[str, Any] = {
        "rag_enabled": True,
        "rag_index_path": str(tmp_path / "rag_index.npz"),
        "rag_refresh_seconds": 0,
        "rag_min_similarity": 0.45,
        "rag_top_k": 20,
        **overrides,
    }
    return KnowledgeIndexSettings(**values)
