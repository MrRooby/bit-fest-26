"""Testy zapytań SQL: `MariaDBKnowledgeSource` i pobieranie rekordów po ID (atrapa puli)."""

from datetime import datetime
from typing import Any

import pytest

from app.core.knowledge_index.source import TABLES, MariaDBKnowledgeSource
from app.modules.assistant.mariadb_knowledge import MariaDBKnowledgeLookup


class _Cursor:
    def __init__(self, pool: "_Pool") -> None:
        self._pool = pool
        self._rows: list[dict[str, Any]] = []

    async def __aenter__(self) -> "_Cursor":
        return self

    async def __aexit__(self, *exc: Any) -> None:
        return None

    async def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
        self._pool.executed.append((sql, params))
        self._rows = self._pool.responses.pop(0) if self._pool.responses else []

    async def fetchall(self) -> list[dict[str, Any]]:
        return list(self._rows)

    async def fetchone(self) -> Any:
        return self._rows[0] if self._rows else None


class _Conn:
    def __init__(self, pool: "_Pool") -> None:
        self._pool = pool

    async def __aenter__(self) -> "_Conn":
        return self

    async def __aexit__(self, *exc: Any) -> None:
        return None

    def cursor(self, cursorclass: Any = None) -> _Cursor:
        return _Cursor(self._pool)


class _Pool:
    def __init__(self, responses: list[list[dict[str, Any]]] | None = None) -> None:
        self.responses = list(responses or [])
        self.executed: list[tuple[str, tuple[Any, ...]]] = []

    def acquire(self) -> _Conn:
        return _Conn(self)


def _assert_read_only(executed: list[tuple[str, tuple[Any, ...]]]) -> None:
    for sql, _ in executed:
        upper = sql.strip().upper()
        assert upper.startswith("SELECT ")
        assert "REGEXP_REPLACE" not in upper
        for word in ("INSERT ", "UPDATE ", "DELETE ", "DROP "):
            assert word not in upper


@pytest.mark.parametrize("table", TABLES)
async def test_fetch_changes_full_and_delta(table) -> None:
    pool = _Pool([[{"id": 1}], []])

    async def provider():
        return pool

    source = MariaDBKnowledgeSource(provider)
    assert await source.fetch_changes(table, None) == [{"id": 1}]
    since = datetime(2026, 12, 5, 11, 59, 58)
    await source.fetch_changes(table, since)

    full_sql, full_params = pool.executed[0]
    delta_sql, delta_params = pool.executed[1]
    assert f"FROM {table} WHERE deleted_at IS NULL" in full_sql and full_params == ()
    assert f"FROM {table} WHERE updated_at >= %s" in delta_sql and delta_params == (since,)
    assert "deleted_at IS NULL" not in delta_sql  # delta widzi też usunięte
    assert "updated_at, deleted_at" in full_sql
    _assert_read_only(pool.executed)


async def test_fetch_changes_rejects_unknown_table() -> None:
    async def provider():
        return _Pool()

    with pytest.raises(ValueError):
        await MariaDBKnowledgeSource(provider).fetch_changes("users", None)  # type: ignore[arg-type]


async def test_fetch_documents_builds_texts_and_chunks_ids() -> None:
    pool = _Pool(
        [
            [{"id": 10, "manufacturer": "Pine64", "model": "PinePhone", "category": "smartfon"}],
            [{"device_id": 10, "trade_name": "PinePhone CE"}],
            [{"device_id": 10, "name": "Modem"}],
        ]
    )

    async def provider():
        return pool

    source = MariaDBKnowledgeSource(provider)
    docs = await source.fetch_documents("device", [10, 10])
    assert [d.text for d in docs] == ["Pine64 PinePhone · smartfon · PinePhone CE · podzespoły: Modem"]
    assert pool.executed[0][1] == (10,)  # duplikaty ID usunięte

    pool.responses = [[] for _ in range(3)]
    pool.executed.clear()
    await source.fetch_documents("component", list(range(1, 1202)))
    assert [len(p) for _, p in pool.executed] == [500, 500, 201]
    _assert_read_only(pool.executed)

    with pytest.raises(ValueError):
        await source.fetch_documents("user", [1])  # type: ignore[arg-type]


async def test_relations_queries_filter_deleted() -> None:
    pool = _Pool([[{"device_id": 1, "trade_name": "X"}], [], [{"instruction_id": 5, "component_id": 2}]])

    async def provider():
        return pool

    source = MariaDBKnowledgeSource(provider)
    trade, bom = await source.fetch_device_relations([1])
    assert trade == [{"device_id": 1, "trade_name": "X"}] and bom == []
    assert await source.fetch_instruction_relations([5]) == [{"instruction_id": 5, "component_id": 2}]
    assert all("deleted_at IS NULL" in sql for sql, _ in pool.executed)
    assert await source.fetch_device_relations([]) == ([], [])


async def test_lookup_by_ids_preserves_order_and_shares_pool() -> None:
    row = {
        "part_number": "X",
        "name": "X",
        "manufacturer": None,
        "category": None,
        "description": None,
        "manufacturer_doc_url": None,
        "alldatasheet_url": None,
        "trust_points": 0,
    }
    pool = _Pool(
        [
            [{**row, "id": 2}, {**row, "id": 5}],
            [{"id": 7, "title": "T", "content": "C"}],
            [{"instruction_id": 7, "component_id": 2}],
        ]
    )
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]
    assert await lookup.get_pool() is pool

    components = await lookup.get_components_by_ids([5, 9, 2, 5])
    assert [c.id for c in components] == [5, 2]
    assert pool.executed[0][1] == (5, 9, 2)
    assert "id IN (%s, %s, %s)" in pool.executed[0][0]

    instructions = await lookup.get_instructions_by_ids([7])
    assert instructions[0].component_ids == [2]
    assert await lookup.get_devices_by_ids([]) == []
    _assert_read_only(pool.executed)
