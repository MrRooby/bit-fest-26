"""Źródło danych indeksu: lekkie zapytania do MariaDB (tylko odczyt, parametryzowane).

`fetch_changes(tabela, since)`:
- `since=None`: pełne załadowanie aktywnych wierszy (`deleted_at IS NULL`),
- `since=t`: wiersze z `updated_at >= t` razem z miękko usuniętymi (indexer je usuwa).
Odejmowanie 2 s od znacznika robi indexer.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Sequence
from datetime import datetime
from typing import Any, Literal, Protocol

import aiomysql

from app.core.knowledge_index.documents import (
    IndexDocument,
    ItemType,
    component_document,
    device_document,
    instruction_documents,
)

TableName = Literal[
    "components",
    "devices",
    "device_trade_names",
    "device_components",
    "instructions",
    "instruction_components",
]
TABLES: tuple[TableName, ...] = (
    "components",
    "devices",
    "device_trade_names",
    "device_components",
    "instructions",
    "instruction_components",
)

_COLUMNS: dict[TableName, str] = {
    "components": "id, part_number, manufacturer, source, trust_points",
    "devices": "id, manufacturer, model, category, trust_points",
    "device_trade_names": "device_id, trade_name",
    "device_components": "device_id, component_id, quantity",
    "instructions": "id",
    "instruction_components": "instruction_id, component_id",
}

_ID_CHUNK = 500


class KnowledgeSource(Protocol):
    """Interfejs źródła danych (MariaDB w produkcji, atrapa w testach)."""

    async def fetch_changes(
        self, table: TableName, since: datetime | None
    ) -> list[dict[str, Any]]: ...

    async def fetch_device_relations(
        self, device_ids: Sequence[int]
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        """Aktywne (`trade_names`, `device_components`) dla podanych urządzeń."""
        ...

    async def fetch_instruction_relations(
        self, instruction_ids: Sequence[int]
    ) -> list[dict[str, Any]]: ...

    async def fetch_documents(
        self, item_type: ItemType, ids: Sequence[int]
    ) -> list[IndexDocument]: ...


def _placeholders(count: int) -> str:
    return ", ".join(["%s"] * count)


def _chunks(ids: Sequence[int], size: int = _ID_CHUNK) -> list[list[int]]:
    unique = list(dict.fromkeys(int(i) for i in ids))
    return [unique[i : i + size] for i in range(0, len(unique), size)]


class MariaDBKnowledgeSource:
    """Implementacja na `aiomysql`; pulę dostaje z zewnątrz (wspólna pula backendu)."""

    def __init__(self, pool_provider: Callable[[], Awaitable[aiomysql.Pool]]) -> None:
        self._pool_provider = pool_provider

    async def _query(self, sql: str, params: Sequence[Any] = ()) -> list[dict[str, Any]]:
        pool = await self._pool_provider()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(sql, tuple(params))
                return list(await cur.fetchall())

    async def fetch_changes(
        self, table: TableName, since: datetime | None
    ) -> list[dict[str, Any]]:
        if table not in _COLUMNS:
            raise ValueError(f"Nieznana tabela indeksu: {table!r}")
        columns = f"{_COLUMNS[table]}, updated_at, deleted_at"
        if since is None:
            return await self._query(f"SELECT {columns} FROM {table} WHERE deleted_at IS NULL")
        return await self._query(
            f"SELECT {columns} FROM {table} WHERE updated_at >= %s", (since,)
        )

    async def fetch_device_relations(
        self, device_ids: Sequence[int]
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        trade_names: list[dict[str, Any]] = []
        components: list[dict[str, Any]] = []
        for chunk in _chunks(device_ids):
            ph = _placeholders(len(chunk))
            trade_names += await self._query(
                "SELECT device_id, trade_name FROM device_trade_names "
                f"WHERE deleted_at IS NULL AND device_id IN ({ph}) ORDER BY id ASC",
                chunk,
            )
            components += await self._query(
                "SELECT device_id, component_id, quantity FROM device_components "
                f"WHERE deleted_at IS NULL AND device_id IN ({ph})",
                chunk,
            )
        return trade_names, components

    async def fetch_instruction_relations(
        self, instruction_ids: Sequence[int]
    ) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        for chunk in _chunks(instruction_ids):
            rows += await self._query(
                "SELECT instruction_id, component_id FROM instruction_components "
                f"WHERE deleted_at IS NULL AND instruction_id IN ({_placeholders(len(chunk))})",
                chunk,
            )
        return rows

    async def fetch_documents(
        self, item_type: ItemType, ids: Sequence[int]
    ) -> list[IndexDocument]:
        docs: list[IndexDocument] = []
        for chunk in _chunks(ids):
            ph = _placeholders(len(chunk))
            if item_type == "component":
                rows = await self._query(
                    "SELECT id, part_number, name, manufacturer, category, description "
                    f"FROM components WHERE deleted_at IS NULL AND id IN ({ph})",
                    chunk,
                )
                docs += [component_document(r) for r in rows]
            elif item_type == "device":
                rows = await self._query(
                    "SELECT id, manufacturer, model, category, description "
                    f"FROM devices WHERE deleted_at IS NULL AND id IN ({ph})",
                    chunk,
                )
                trade_rows = await self._query(
                    "SELECT device_id, trade_name FROM device_trade_names "
                    f"WHERE deleted_at IS NULL AND device_id IN ({ph}) ORDER BY id ASC",
                    chunk,
                )
                part_rows = await self._query(
                    "SELECT dc.device_id, c.name FROM device_components dc "
                    "INNER JOIN components c ON c.id = dc.component_id AND c.deleted_at IS NULL "
                    f"WHERE dc.deleted_at IS NULL AND dc.device_id IN ({ph}) "
                    "ORDER BY c.trust_points DESC, c.id ASC",
                    chunk,
                )
                trade: dict[int, list[str]] = {}
                for r in trade_rows:
                    trade.setdefault(int(r["device_id"]), []).append(r["trade_name"])
                parts: dict[int, list[str]] = {}
                for r in part_rows:
                    parts.setdefault(int(r["device_id"]), []).append(r["name"])
                docs += [
                    device_document(r, trade.get(int(r["id"]), ()), parts.get(int(r["id"]), ()))
                    for r in rows
                ]
            elif item_type == "instruction":
                rows = await self._query(
                    "SELECT id, title, content FROM instructions "
                    f"WHERE deleted_at IS NULL AND id IN ({ph})",
                    chunk,
                )
                for r in rows:
                    docs += instruction_documents(r)
            else:
                raise ValueError(f"Nieznany typ rekordu: {item_type!r}")
        return docs
