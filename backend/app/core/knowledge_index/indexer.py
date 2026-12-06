"""Wspólny indexer: Warstwa A (zawsze) + Warstwa B (gdy jest klient embeddingów).

Przy starcie (w tle, bez blokowania FastAPI):
1. pełne załadowanie Warstwy A z MariaDB,
2. wczytanie pliku Warstwy B; gdy go brak albo zbudowano go innym modelem, budowa od zera.
Potem co `RAG_REFRESH_SECONDS`: delta po `updated_at >= znacznik - 2 s` dla wszystkich tabel
(także `device_trade_names` i `device_components`, które odświeżają klucze, BOM i wektor
urządzenia). Znaczniki to `MAX(updated_at)` z bazy, osobno dla każdej tabeli i warstwy.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import defaultdict
from collections.abc import Iterable, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

from pydantic import BaseModel

from app.core.knowledge_index.config import KnowledgeIndexSettings
from app.core.knowledge_index.documents import IndexDocument, ItemType
from app.core.knowledge_index.embeddings import EmbeddingProvider
from app.core.knowledge_index.source import TABLES, KnowledgeSource, TableName
from app.core.knowledge_index.symbolic import SymbolicCatalogIndex
from app.core.knowledge_index.vector_index import (
    VectorHit,
    VectorIndex,
    text_hash,
    try_build_lock,
)

logger = logging.getLogger(__name__)

WATERMARK_SAFETY = timedelta(seconds=2)
_DOC_BATCH = 256
_INITIAL_RETRY_SECONDS = 30.0


class KnowledgeIndexStatus(BaseModel):
    """Stan indeksu dla logów i `GET /api/assistant/status`."""

    symbolic_ready: bool
    semantic_enabled: bool
    semantic_ready: bool
    components: int
    devices: int
    instructions: int
    vectors: int
    embedding_model: str | None = None
    last_refresh_at: datetime | None = None


def _parse_watermark(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def _max_updated(rows: Iterable[dict[str, Any]], current: datetime | None) -> datetime | None:
    best = current
    for row in rows:
        value = row.get("updated_at")
        if isinstance(value, datetime) and (best is None or value > best):
            best = value
    return best


def _since(watermark: datetime | None) -> datetime | None:
    return watermark - WATERMARK_SAFETY if watermark is not None else None


def _is_deleted(row: dict[str, Any]) -> bool:
    return row.get("deleted_at") is not None


def _changed_documents(index: VectorIndex, docs: Sequence[IndexDocument]) -> list[IndexDocument]:
    """Dokumenty rekordów, których zestaw fragmentów lub tekst różni się od indeksu."""
    by_record: dict[tuple[str, int], list[IndexDocument]] = defaultdict(list)
    for doc in docs:
        by_record[(doc.item_type, doc.item_id)].append(doc)
    changed: list[IndexDocument] = []
    for (item_type, item_id), record_docs in by_record.items():
        new = {d.key: text_hash(d.text) for d in record_docs}
        if index.record_hashes(item_type, item_id) != new:
            changed.extend(record_docs)
    return changed


class KnowledgeIndex:
    """Indeks wiedzy w `app.state.knowledge_index`, współdzielony przez LLM i VLM."""

    def __init__(
        self,
        settings: KnowledgeIndexSettings,
        source: KnowledgeSource,
        embedder: EmbeddingProvider | None = None,
    ) -> None:
        self._settings = settings
        self._source = source
        self._embedder = embedder
        self.symbolic = SymbolicCatalogIndex()
        self.vectors: VectorIndex | None = None
        self._symbolic_ready = False
        self._watermarks: dict[str, datetime | None] = {t: None for t in TABLES}
        self._last_refresh_at: datetime | None = None
        self._task: asyncio.Task[None] | None = None
        self._refresh_lock = asyncio.Lock()

    # --- Stan -------------------------------------------------------------------------

    @property
    def settings(self) -> KnowledgeIndexSettings:
        return self._settings

    @property
    def symbolic_ready(self) -> bool:
        return self._symbolic_ready

    @property
    def semantic_enabled(self) -> bool:
        return self._embedder is not None

    @property
    def semantic_ready(self) -> bool:
        return self._embedder is not None and self.vectors is not None and len(self.vectors) > 0

    def status(self) -> KnowledgeIndexStatus:
        stats = self.symbolic.stats()
        return KnowledgeIndexStatus(
            symbolic_ready=self._symbolic_ready,
            semantic_enabled=self.semantic_enabled,
            semantic_ready=self.semantic_ready,
            components=stats.components,
            devices=stats.devices,
            instructions=stats.instructions,
            vectors=len(self.vectors) if self.vectors is not None else 0,
            embedding_model=self._embedder.model if self._embedder is not None else None,
            last_refresh_at=self._last_refresh_at,
        )

    # --- Cykl życia -------------------------------------------------------------------

    def start(self) -> None:
        """Uruchamia ładowanie i odświeżanie w tle (wołać w działającej pętli asyncio)."""
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._run(), name="knowledge-index")

    async def aclose(self) -> None:
        task, self._task = self._task, None
        if task is not None:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
            except Exception:
                logger.exception("Zadanie indeksu wiedzy zakończyło się błędem.")
        if self._embedder is not None:
            await self._embedder.aclose()

    async def _run(self) -> None:
        while not self._symbolic_ready:
            try:
                await self.load_symbolic()
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Nie udało się załadować Warstwy A indeksu; ponowię próbę.")
                await asyncio.sleep(self._retry_seconds())
        if self._embedder is not None:
            try:
                await self.load_or_build_vectors()
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Nie udało się przygotować Warstwy B; działa Warstwa A.")
        interval = self._settings.rag_refresh_seconds
        while interval > 0:
            await asyncio.sleep(interval)
            try:
                await self.refresh()
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Odświeżanie indeksu wiedzy nie powiodło się.")

    def _retry_seconds(self) -> float:
        interval = self._settings.rag_refresh_seconds
        return min(interval, _INITIAL_RETRY_SECONDS) if interval > 0 else _INITIAL_RETRY_SECONDS

    # --- Warstwa A --------------------------------------------------------------------

    async def load_symbolic(self) -> None:
        """Pełne załadowanie Warstwy A (lekkie kolumny, bez AI)."""
        started = time.perf_counter()
        rows = {t: await self._source.fetch_changes(t, None) for t in TABLES}
        index = SymbolicCatalogIndex()
        for r in rows["components"]:
            index.upsert_component(
                int(r["id"]),
                r["part_number"],
                manufacturer=r.get("manufacturer"),
                source=r.get("source"),
                trust_points=int(r.get("trust_points") or 0),
            )
        for r in rows["devices"]:
            index.upsert_device(
                int(r["id"]),
                r["manufacturer"],
                r["model"],
                category=r.get("category"),
                trust_points=int(r.get("trust_points") or 0),
            )
        for r in rows["instructions"]:
            index.upsert_instruction(int(r["id"]))
        self._apply_device_relations(
            index, rows["device_trade_names"], rows["device_components"], index.device_ids()
        )
        self._apply_instruction_relations(
            index, rows["instruction_components"], index.instruction_ids()
        )
        self.symbolic = index
        self._watermarks = {t: _max_updated(rows[t], None) for t in TABLES}
        self._symbolic_ready = True
        self._last_refresh_at = datetime.now(UTC)
        stats = index.stats()
        logger.info(
            "Warstwa A indeksu gotowa w %.2f s: %d komponentów, %d urządzeń, %d instrukcji, "
            "%d powiązań BOM.",
            time.perf_counter() - started,
            stats.components,
            stats.devices,
            stats.instructions,
            stats.bom_links,
        )

    @staticmethod
    def _apply_device_relations(
        index: SymbolicCatalogIndex,
        trade_rows: Sequence[dict[str, Any]],
        bom_rows: Sequence[dict[str, Any]],
        device_ids: Iterable[int],
    ) -> None:
        trade: dict[int, list[str]] = defaultdict(list)
        for r in trade_rows:
            if not _is_deleted(r):
                trade[int(r["device_id"])].append(r["trade_name"])
        bom: dict[int, dict[int, int]] = defaultdict(dict)
        for r in bom_rows:
            if not _is_deleted(r):
                bom[int(r["device_id"])][int(r["component_id"])] = int(r.get("quantity") or 1)
        for device_id in device_ids:
            index.set_device_trade_names(device_id, trade.get(device_id, ()))
            index.set_device_bom(device_id, bom.get(device_id, {}))

    @staticmethod
    def _apply_instruction_relations(
        index: SymbolicCatalogIndex,
        rows: Sequence[dict[str, Any]],
        instruction_ids: Iterable[int],
    ) -> None:
        links: dict[int, set[int]] = defaultdict(set)
        for r in rows:
            if not _is_deleted(r):
                links[int(r["instruction_id"])].add(int(r["component_id"]))
        for instruction_id in instruction_ids:
            index.set_instruction_components(instruction_id, links.get(instruction_id, ()))

    async def _fetch_deltas(
        self, watermarks: dict[str, datetime | None]
    ) -> dict[TableName, list[dict[str, Any]]]:
        return {t: await self._source.fetch_changes(t, _since(watermarks.get(t))) for t in TABLES}

    async def refresh_symbolic(self) -> dict[TableName, list[dict[str, Any]]]:
        """Delta Warstwy A. Operacje są idempotentne, więc nakładka 2 s jest bezpieczna."""
        if not self._symbolic_ready:
            await self.load_symbolic()
            return {t: [] for t in TABLES}
        deltas = await self._fetch_deltas(self._watermarks)
        index = self.symbolic
        for r in deltas["components"]:
            if _is_deleted(r):
                index.remove_component(int(r["id"]))
            else:
                index.upsert_component(
                    int(r["id"]),
                    r["part_number"],
                    manufacturer=r.get("manufacturer"),
                    source=r.get("source"),
                    trust_points=int(r.get("trust_points") or 0),
                )
        touched_devices: set[int] = set()
        for r in deltas["devices"]:
            device_id = int(r["id"])
            if _is_deleted(r):
                index.remove_device(device_id)
            else:
                index.upsert_device(
                    device_id,
                    r["manufacturer"],
                    r["model"],
                    category=r.get("category"),
                    trust_points=int(r.get("trust_points") or 0),
                )
                touched_devices.add(device_id)
        touched_devices |= {int(r["device_id"]) for r in deltas["device_trade_names"]}
        touched_devices |= {int(r["device_id"]) for r in deltas["device_components"]}
        touched_devices = {d for d in touched_devices if index.has_device(d)}
        if touched_devices:
            trade_rows, bom_rows = await self._source.fetch_device_relations(sorted(touched_devices))
            self._apply_device_relations(index, trade_rows, bom_rows, touched_devices)

        touched_instructions: set[int] = set()
        for r in deltas["instructions"]:
            instruction_id = int(r["id"])
            if _is_deleted(r):
                index.remove_instruction(instruction_id)
            else:
                index.upsert_instruction(instruction_id)
                touched_instructions.add(instruction_id)
        touched_instructions |= {int(r["instruction_id"]) for r in deltas["instruction_components"]}
        touched_instructions = {i for i in touched_instructions if index.has_instruction(i)}
        if touched_instructions:
            rows = await self._source.fetch_instruction_relations(sorted(touched_instructions))
            self._apply_instruction_relations(index, rows, touched_instructions)

        for table in TABLES:
            self._watermarks[table] = _max_updated(deltas[table], self._watermarks[table])
        return deltas

    # --- Warstwa B --------------------------------------------------------------------

    async def load_or_build_vectors(self) -> None:
        """Wczytuje plik Warstwy B albo buduje ją od zera (inny model, brak pliku)."""
        if self._embedder is None:
            return
        path = self._settings.rag_index_path
        loaded = VectorIndex.load(path, expected_model=self._embedder.model)
        if loaded is not None:
            loaded.refresh_linked(self.symbolic.is_linked)
            self.vectors = loaded
            logger.info("Wczytano Warstwę B z %s: %d wektorów.", path, len(loaded))
            await self.refresh_vectors()
            return
        with try_build_lock(path) as acquired:
            if not acquired:
                logger.info("Inny proces buduje Warstwę B (%s); poczekam na plik.", path)
                return
            await self.build_vectors()

    async def build_vectors(self) -> VectorIndex:
        """Pełna budowa Warstwy B z rekordów obecnych w Warstwie A i zapis do pliku."""
        if self._embedder is None:
            raise RuntimeError("Warstwa B wymaga klienta embeddingów (RAG_ENABLED=true).")
        started = time.perf_counter()
        # Znaczniki sprzed budowy: zmiany w trakcie budowy złapie kolejna delta.
        watermarks = dict(self._watermarks)
        index = VectorIndex(self._embedder.model)
        targets: list[tuple[ItemType, list[int]]] = [
            ("device", self.symbolic.device_ids()),
            ("instruction", self.symbolic.instruction_ids()),
            ("component", self.symbolic.component_ids()),
        ]
        total = 0
        for item_type, ids in targets:
            for start in range(0, len(ids), _DOC_BATCH):
                docs = await self._source.fetch_documents(item_type, ids[start : start + _DOC_BATCH])
                total += await self._embed_into(index, docs)
            logger.info("Warstwa B: %s gotowe (%d wektorów łącznie).", item_type, total)
        index.watermarks = {t: w.isoformat() for t, w in watermarks.items() if w is not None}
        index.refresh_linked(self.symbolic.is_linked)
        index.save(self._settings.rag_index_path)
        self.vectors = index
        logger.info(
            "Warstwa B zbudowana w %.1f s: %d wektorów, zapisano %s.",
            time.perf_counter() - started,
            len(index),
            self._settings.rag_index_path,
        )
        return index

    async def _embed_into(self, index: VectorIndex, docs: Sequence[IndexDocument]) -> int:
        if not docs or self._embedder is None:
            return 0
        vectors = await self._embedder.embed([d.text for d in docs], kind="document")
        index.upsert(
            [(d.key, d.item_type, d.item_id) for d in docs],
            vectors,
            hashes=[text_hash(d.text) for d in docs],
        )
        return len(docs)

    async def refresh_vectors(self) -> bool:
        """Delta Warstwy B po własnych znacznikach (zapisanych w pliku). Zwraca, czy zapisano."""
        if self._embedder is None:
            return False
        if self.vectors is None:
            loaded = VectorIndex.load(
                self._settings.rag_index_path, expected_model=self._embedder.model
            )
            if loaded is None:
                await self.load_or_build_vectors()
                return self.vectors is not None
            self.vectors = loaded
        index = self.vectors
        watermarks = {t: _parse_watermark(index.watermarks.get(t)) for t in TABLES}
        deltas = await self._fetch_deltas(watermarks)

        affected: dict[ItemType, set[int]] = {"component": set(), "device": set(), "instruction": set()}
        affected["component"] |= {int(r["id"]) for r in deltas["components"]}
        for component_id in affected["component"]:
            # Nazwa komponentu jest częścią tekstu urządzenia.
            affected["device"].update(self.symbolic.devices_containing(component_id))
        affected["device"] |= {int(r["id"]) for r in deltas["devices"]}
        affected["device"] |= {int(r["device_id"]) for r in deltas["device_trade_names"]}
        affected["device"] |= {int(r["device_id"]) for r in deltas["device_components"]}
        affected["instruction"] |= {int(r["id"]) for r in deltas["instructions"]}

        presence = {
            "component": self.symbolic.has_component,
            "device": self.symbolic.has_device,
            "instruction": self.symbolic.has_instruction,
        }
        removed = index.remove_records(
            (item_type, item_id)
            for item_type, ids in affected.items()
            for item_id in ids
            if not presence[item_type](item_id)
        )
        # Nakładka 2 s zwraca też wiersze już przetworzone: embedding liczymy tylko dla
        # rekordów, których tekst faktycznie się zmienił (porównanie skrótów).
        embedded = 0
        for item_type, ids in affected.items():
            active = sorted(i for i in ids if presence[item_type](i))
            for start in range(0, len(active), _DOC_BATCH):
                docs = await self._source.fetch_documents(item_type, active[start : start + _DOC_BATCH])
                changed = _changed_documents(index, docs)
                removed += index.remove_records(
                    {(d.item_type, d.item_id) for d in changed if d.item_type == "instruction"}
                )
                embedded += await self._embed_into(index, changed)

        new_watermarks = {t: _max_updated(deltas[t], watermarks[t]) for t in TABLES}
        changed_marks = {t: w.isoformat() for t, w in new_watermarks.items() if w is not None}
        index.refresh_linked(self.symbolic.is_linked)
        if embedded or removed or changed_marks != index.watermarks:
            index.watermarks = changed_marks
            index.save(self._settings.rag_index_path)
            if embedded or removed:
                logger.info(
                    "Warstwa B: %d nowych/zmienionych, %d usuniętych wektorów.", embedded, removed
                )
            return True
        return False

    # --- Odświeżanie i wyszukiwanie ---------------------------------------------------

    async def refresh(self) -> None:
        """Jedno odświeżenie obu warstw (Warstwa B po A, bo korzysta z jej relacji)."""
        async with self._refresh_lock:
            await self.refresh_symbolic()
            if self._embedder is not None:
                try:
                    await self.refresh_vectors()
                except Exception:
                    logger.exception("Odświeżanie Warstwy B nie powiodło się; Warstwa A działa.")
            self._last_refresh_at = datetime.now(UTC)

    async def semantic_search(
        self,
        text: str,
        *,
        top_k: int | None = None,
        types: Iterable[str] | None = None,
    ) -> list[VectorHit]:
        """Top-K rekordów podobnych do pytania. Rzuca `EmbeddingError` przy awarii dostawcy."""
        if not self.semantic_ready or self._embedder is None or self.vectors is None:
            return []
        query = await self._embedder.embed([text], kind="query")
        hits = self.vectors.search(
            query[0],
            top_k=top_k or self._settings.rag_top_k,
            min_similarity=self._settings.rag_min_similarity,
            linked_bonus=self._settings.rag_linked_bonus,
            types=types,
        )
        presence = {
            "component": self.symbolic.has_component,
            "device": self.symbolic.has_device,
            "instruction": self.symbolic.has_instruction,
        }
        # Rekord usunięty po ostatniej delcie Warstwy B nie trafia do kontekstu.
        if self._symbolic_ready:
            hits = [h for h in hits if presence[h.item_type](h.item_id)]
        return hits
