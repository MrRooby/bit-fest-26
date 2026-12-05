"""Warstwa B: macierz wektorów `float16` w `numpy` + metadane, zapis atomowy z blokadą.

Wiersze są znormalizowane, więc iloczyn skalarny = podobieństwo kosinusowe. Indeks trzyma
tylko klucz, typ, ID rekordu i wektor; treść pobieramy z MariaDB po `PRIMARY KEY`.
Plik `.npz` zapisujemy do `.tmp` i podmieniamy `os.replace` pod blokadą `fcntl.flock`.
"""

from __future__ import annotations

import fcntl
import hashlib
import json
import logging
import os
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from app.core.knowledge_index.documents import ITEM_TYPES, ItemType

logger = logging.getLogger(__name__)

FORMAT_VERSION = 1
_TYPE_CODES: dict[str, int] = {t: i for i, t in enumerate(ITEM_TYPES)}


@dataclass(frozen=True, slots=True)
class VectorHit:
    item_type: ItemType
    item_id: int
    key: str
    similarity: float
    score: float


class VectorIndex:
    """Indeks wektorowy w pamięci. Modyfikacje wykonuje tylko indexer (jedna pętla asyncio)."""

    def __init__(self, model: str, dim: int | None = None) -> None:
        self.model = model
        self.dim = dim
        self.watermarks: dict[str, str] = {}
        self._keys: list[str] = []
        self._row_by_key: dict[str, int] = {}
        self._types = np.zeros(0, dtype=np.int8)
        self._ids = np.zeros(0, dtype=np.int64)
        self._linked = np.zeros(0, dtype=bool)
        # Skrót tekstu dokumentu: delta liczy embedding tylko dla zmienionych tekstów.
        self._hashes = np.zeros(0, dtype=np.uint64)
        self._vectors = np.zeros((0, dim or 0), dtype=np.float16)

    def __len__(self) -> int:
        return len(self._keys)

    @property
    def keys(self) -> list[str]:
        return list(self._keys)

    def record_count(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for item_type, code in _TYPE_CODES.items():
            mask = self._types == code
            counts[item_type] = int(np.unique(self._ids[mask]).size) if mask.any() else 0
        return counts

    # --- Modyfikacje --------------------------------------------------------------------

    def record_hashes(self, item_type: str, item_id: int) -> dict[str, int]:
        """Klucze fragmentów rekordu i skróty ich tekstów."""
        mask = (self._types == _TYPE_CODES[item_type]) & (self._ids == item_id)
        return {self._keys[int(row)]: int(self._hashes[row]) for row in np.flatnonzero(mask)}

    def upsert(
        self,
        entries: Sequence[tuple[str, ItemType, int]],
        vectors: np.ndarray,
        *,
        hashes: Sequence[int] | None = None,
    ) -> None:
        """Dodaje albo nadpisuje wektory po kluczu (operacja idempotentna)."""
        if not entries:
            return
        hash_values = list(hashes) if hashes is not None else [0] * len(entries)
        vectors = np.asarray(vectors, dtype=np.float32)
        if vectors.ndim != 2 or vectors.shape[0] != len(entries):
            raise ValueError("Liczba wektorów musi odpowiadać liczbie wpisów.")
        if len(self) == 0:
            # Pusty indeks przyjmuje wymiar pierwszej partii wektorów.
            self.dim = int(vectors.shape[1])
            self._vectors = np.zeros((0, self.dim), dtype=np.float16)
        if vectors.shape[1] != self.dim:
            raise ValueError(f"Wymiar wektora {vectors.shape[1]} != {self.dim} w indeksie.")

        new_rows: list[int] = []
        for i, (key, item_type, item_id) in enumerate(entries):
            row = self._row_by_key.get(key)
            if row is None:
                new_rows.append(i)
                continue
            self._vectors[row] = vectors[i].astype(np.float16)
            self._types[row] = _TYPE_CODES[item_type]
            self._ids[row] = item_id
            self._hashes[row] = hash_values[i]
        if new_rows:
            start = len(self._keys)
            for offset, i in enumerate(new_rows):
                key = entries[i][0]
                self._keys.append(key)
                self._row_by_key[key] = start + offset
            self._vectors = np.vstack([self._vectors, vectors[new_rows].astype(np.float16)])
            self._types = np.concatenate(
                [self._types, np.array([_TYPE_CODES[entries[i][1]] for i in new_rows], np.int8)]
            )
            self._ids = np.concatenate(
                [self._ids, np.array([entries[i][2] for i in new_rows], np.int64)]
            )
            self._linked = np.concatenate([self._linked, np.zeros(len(new_rows), dtype=bool)])
            self._hashes = np.concatenate(
                [self._hashes, np.array([hash_values[i] for i in new_rows], np.uint64)]
            )

    def remove_records(self, records: Iterable[tuple[ItemType, int]]) -> int:
        """Usuwa wszystkie wektory (także fragmenty instrukcji) podanych rekordów."""
        wanted = {(_TYPE_CODES[t], int(i)) for t, i in records}
        if not wanted or not len(self):
            return 0
        keep = np.array(
            [(int(t), int(i)) not in wanted for t, i in zip(self._types, self._ids)], dtype=bool
        )
        removed = int((~keep).sum())
        if removed:
            self._apply_mask(keep)
        return removed

    def _apply_mask(self, keep: np.ndarray) -> None:
        self._keys = [k for k, ok in zip(self._keys, keep) if ok]
        self._row_by_key = {k: i for i, k in enumerate(self._keys)}
        self._vectors = self._vectors[keep]
        self._types = self._types[keep]
        self._ids = self._ids[keep]
        self._linked = self._linked[keep]
        self._hashes = self._hashes[keep]

    def refresh_linked(self, is_linked: Callable[[str, int], bool]) -> None:
        """Przelicza flagę powiązania z BOM/instrukcją (premia rankingowa)."""
        self._linked = np.array(
            [is_linked(ITEM_TYPES[int(t)], int(i)) for t, i in zip(self._types, self._ids)],
            dtype=bool,
        )

    # --- Wyszukiwanie -------------------------------------------------------------------

    def search(
        self,
        query: np.ndarray,
        *,
        top_k: int,
        min_similarity: float,
        linked_bonus: float = 0.05,
        types: Iterable[str] | None = None,
    ) -> list[VectorHit]:
        """Top-K rekordów (najlepszy fragment na rekord). Próg dotyczy podobieństwa bez premii."""
        if not len(self) or top_k <= 0:
            return []
        q = np.asarray(query, dtype=np.float32).reshape(-1)
        if q.shape[0] != self.dim:
            raise ValueError(f"Wymiar zapytania {q.shape[0]} != {self.dim} w indeksie.")
        norm = float(np.linalg.norm(q))
        if norm == 0.0:
            return []
        q = q / norm
        similarity = self._vectors.astype(np.float32) @ q
        mask = similarity >= min_similarity
        if types is not None:
            codes = [_TYPE_CODES[t] for t in types if t in _TYPE_CODES]
            mask &= np.isin(self._types, codes)
        candidates = np.flatnonzero(mask)
        if candidates.size == 0:
            return []
        scores = similarity[candidates] + linked_bonus * self._linked[candidates]
        order = candidates[np.argsort(-scores, kind="stable")]

        hits: list[VectorHit] = []
        seen: set[tuple[int, int]] = set()
        for row in order:
            record = (int(self._types[row]), int(self._ids[row]))
            if record in seen:
                continue
            seen.add(record)
            sim = float(similarity[row])
            hits.append(
                VectorHit(
                    item_type=ITEM_TYPES[record[0]],
                    item_id=record[1],
                    key=self._keys[row],
                    similarity=sim,
                    score=sim + (linked_bonus if self._linked[row] else 0.0),
                )
            )
            if len(hits) >= top_k:
                break
        return hits

    # --- Zapis i odczyt -----------------------------------------------------------------

    def save(self, path: str | os.PathLike[str]) -> None:
        """Zapis atomowy: `.tmp` -> `os.replace`, pod wyłączną blokadą pliku."""
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        meta = {
            "format": FORMAT_VERSION,
            "model": self.model,
            "dim": self.dim,
            "watermarks": self.watermarks,
        }
        tmp = target.with_name(target.name + ".tmp")
        with file_lock(target, exclusive=True):
            with open(tmp, "wb") as fh:
                np.savez(
                    fh,
                    vectors=self._vectors,
                    types=self._types,
                    ids=self._ids,
                    hashes=self._hashes,
                    keys=np.array(self._keys, dtype=np.str_),
                    meta=np.array(json.dumps(meta)),
                )
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, target)

    @classmethod
    def load(
        cls,
        path: str | os.PathLike[str],
        *,
        expected_model: str | None = None,
        expected_dim: int | None = None,
    ) -> VectorIndex | None:
        """Wczytuje indeks; `None` gdy brak pliku, plik uszkodzony albo inny model/wymiar."""
        target = Path(path)
        if not target.exists():
            return None
        try:
            with file_lock(target, exclusive=False):
                with np.load(target, allow_pickle=False) as data:
                    meta: Mapping[str, Any] = json.loads(str(data["meta"]))
                    vectors = np.asarray(data["vectors"], dtype=np.float16)
                    types = np.asarray(data["types"], dtype=np.int8)
                    ids = np.asarray(data["ids"], dtype=np.int64)
                    hashes = np.asarray(data["hashes"], dtype=np.uint64)
                    keys = [str(k) for k in data["keys"]]
        except Exception:
            logger.exception("Nie udało się wczytać indeksu wektorowego %s.", target)
            return None
        if meta.get("format") != FORMAT_VERSION:
            logger.warning("Indeks %s ma nieobsługiwany format %r.", target, meta.get("format"))
            return None
        if expected_model is not None and meta.get("model") != expected_model:
            logger.warning(
                "Indeks %s zbudowano modelem %r, a skonfigurowano %r: przebudowa.",
                target,
                meta.get("model"),
                expected_model,
            )
            return None
        dim = meta.get("dim")
        if expected_dim is not None and dim != expected_dim:
            return None
        if not (len(keys) == vectors.shape[0] == types.shape[0] == ids.shape[0] == hashes.shape[0]):
            logger.warning("Indeks %s ma niespójne tablice.", target)
            return None
        index = cls(str(meta.get("model")), int(dim) if dim else None)
        index.watermarks = {str(k): str(v) for k, v in (meta.get("watermarks") or {}).items()}
        index._keys = keys
        index._row_by_key = {k: i for i, k in enumerate(keys)}
        index._vectors = vectors
        index._types = types
        index._ids = ids
        index._hashes = hashes
        index._linked = np.zeros(len(keys), dtype=bool)
        return index


def text_hash(text: str) -> int:
    """Stabilny 64-bitowy skrót tekstu dokumentu (niezależny od procesu)."""
    return int.from_bytes(hashlib.blake2b(text.encode("utf-8"), digest_size=8).digest(), "big")


@contextmanager
def file_lock(path: str | os.PathLike[str], *, exclusive: bool) -> Iterator[None]:
    """Blokada `fcntl.flock` na pliku `<path>.lock` (współdzielona przy odczycie)."""
    lock_path = Path(str(path) + ".lock")
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    with open(lock_path, "a+") as fh:
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH)
        try:
            yield
        finally:
            fcntl.flock(fh.fileno(), fcntl.LOCK_UN)


@contextmanager
def try_build_lock(path: str | os.PathLike[str]) -> Iterator[bool]:
    """Nieblokująca blokada budowy: tylko jeden worker liczy embeddingi naraz."""
    lock_path = Path(str(path) + ".build.lock")
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    with open(lock_path, "a+") as fh:
        try:
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
            return
        try:
            yield True
        finally:
            fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
