"""Implementacja `AssistantKnowledgeLookup` i `InventoryKnowledgeLookup` w MariaDB (tylko odczyt)."""

import asyncio
from collections import defaultdict
from collections.abc import Mapping, Sequence
from typing import Any

import aiomysql

from app.modules.assistant.knowledge import (
    MIN_NAME_MATCH_CHARS,
    BuildableProjectInfo,
    ComponentInfo,
    DeviceComponentInfo,
    DeviceInfo,
    InstructionInfo,
    MissingComponentInfo,
    UserInventoryItemInfo,
    UserInventorySummary,
    clean_stems,
    normalize_term,
)
from app.modules.identification.mariadb_catalog import parse_mariadb_url

_NORM_PATTERN = "[[:space:]_./-]+"


def _norm_sql(column_expr: str) -> str:
    return f"REGEXP_REPLACE(LOWER({column_expr}), '{_NORM_PATTERN}', '')"


_NORM_PART = _norm_sql("part_number")
_NORM_NAME = _norm_sql("name")
_NORM_MODEL = _norm_sql("d.model")
_NORM_MFG_MODEL = _norm_sql("CONCAT(d.manufacturer, d.model)")
_NORM_TN = _norm_sql("COALESCE(tn.trade_name, '')")


def _stem_sql(column_expr: str) -> str:
    """Rdzeń jako podciąg kolumny bez wielkości liter (parametr: rdzeń)."""
    return f"INSTR(LOWER(COALESCE({column_expr}, '')), %s) > 0"


def _any_stem_sql(columns: Sequence[str], stems: Sequence[str]) -> tuple[str, list[Any]]:
    """`(kol1 ~ s1 OR kol2 ~ s1 OR ...)` dla wszystkich rdzeni; pusty warunek to FALSE."""
    clauses: list[str] = []
    params: list[Any] = []
    for stem in stems:
        for column in columns:
            clauses.append(_stem_sql(column))
            params.append(stem)
    return ("(" + " OR ".join(clauses) + ")" if clauses else "FALSE"), params

_SELECT_COMPONENT_BY_ID_SQL = (
    "SELECT id, part_number, name, manufacturer, category, description, "
    "manufacturer_doc_url, alldatasheet_url, trust_points "
    "FROM components "
    "WHERE deleted_at IS NULL AND id = %s "
    "LIMIT 1"
)

_SELECT_DEVICE_BY_ID_SQL = (
    "SELECT id, manufacturer, model, category, description, "
    "manufacturer_doc_url, trust_points "
    "FROM devices "
    "WHERE deleted_at IS NULL AND id = %s "
    "LIMIT 1"
)

_SELECT_COMPONENTS_BY_IDS_SQL = (
    "SELECT id, part_number, name, manufacturer, category, description, "
    "manufacturer_doc_url, alldatasheet_url, trust_points "
    "FROM components "
    "WHERE deleted_at IS NULL AND id IN ({placeholders})"
)

_SELECT_DEVICES_BY_IDS_SQL = (
    "SELECT id, manufacturer, model, category, description, "
    "manufacturer_doc_url, trust_points "
    "FROM devices "
    "WHERE deleted_at IS NULL AND id IN ({placeholders})"
)

_SELECT_INSTRUCTIONS_BY_IDS_SQL = (
    "SELECT id, title, content FROM instructions "
    "WHERE deleted_at IS NULL AND id IN ({placeholders})"
)

_SELECT_DEVICE_TRADE_NAMES_SQL = (
    "SELECT device_id, trade_name "
    "FROM device_trade_names "
    "WHERE deleted_at IS NULL AND device_id IN ({placeholders}) "
    "ORDER BY id ASC"
)

_SELECT_DEVICE_COMPONENTS_SQL = (
    "SELECT dc.device_id, dc.quantity, "
    "c.id, c.part_number, c.name, c.manufacturer, c.category, "
    "c.description, c.manufacturer_doc_url, c.alldatasheet_url, c.trust_points "
    "FROM device_components dc "
    "INNER JOIN components c ON c.id = dc.component_id "
    "WHERE dc.deleted_at IS NULL AND c.deleted_at IS NULL "
    "AND dc.device_id IN ({placeholders}) "
    "ORDER BY c.trust_points DESC, c.id ASC"
)

_INSTRUCTION_HAS_COMPONENT_SQL = (
    "EXISTS (SELECT 1 FROM instruction_components ic "
    "INNER JOIN components c ON c.id = ic.component_id AND c.deleted_at IS NULL "
    "WHERE ic.instruction_id = i.id AND ic.deleted_at IS NULL "
    "AND ic.component_id IN ({placeholders}))"
)

_SELECT_INSTRUCTION_COMPONENTS_SQL = (
    "SELECT ic.instruction_id, ic.component_id "
    "FROM instruction_components ic "
    "INNER JOIN components c ON c.id = ic.component_id "
    "WHERE ic.deleted_at IS NULL AND c.deleted_at IS NULL "
    "AND ic.instruction_id IN ({placeholders}) "
    "ORDER BY ic.instruction_id ASC, ic.component_id ASC"
)

_SELECT_USER_ID_SQL = "SELECT id FROM users WHERE username = %s LIMIT 1"

_SELECT_USER_EXISTS_SQL = "SELECT id FROM users WHERE id = %s LIMIT 1"

_SELECT_USER_INVENTORY_SQL = (
    "SELECT c.id AS component_id, c.part_number, c.name, "
    "ii.quantity AS quantity, NULL AS from_device "
    "FROM inventory_items ii "
    "INNER JOIN components c ON c.id = ii.component_id AND c.deleted_at IS NULL "
    "WHERE ii.user_id = %s AND ii.component_id IS NOT NULL AND ii.quantity > 0 "
    "UNION ALL "
    "SELECT c.id AS component_id, c.part_number, c.name, "
    "ii.quantity * dc.quantity AS quantity, "
    "TRIM(CONCAT(d.manufacturer, ' ', d.model)) AS from_device "
    "FROM inventory_items ii "
    "INNER JOIN devices d ON d.id = ii.device_id AND d.deleted_at IS NULL "
    "INNER JOIN device_components dc ON dc.device_id = d.id AND dc.deleted_at IS NULL "
    "INNER JOIN components c ON c.id = dc.component_id AND c.deleted_at IS NULL "
    "WHERE ii.user_id = %s AND ii.device_id IS NOT NULL "
    "AND ii.quantity > 0 AND dc.quantity > 0"
)

_SELECT_ACTIVE_INSTRUCTION_REQUIREMENTS_SQL = (
    "SELECT i.id AS instruction_id, i.title, i.content, "
    "ic.component_id, ic.quantity AS required_qty, "
    "c.part_number, c.name "
    "FROM instructions i "
    "INNER JOIN instruction_components ic "
    "ON ic.instruction_id = i.id AND ic.deleted_at IS NULL "
    "INNER JOIN components c "
    "ON c.id = ic.component_id AND c.deleted_at IS NULL "
    "WHERE i.deleted_at IS NULL AND ic.quantity > 0 "
    "ORDER BY i.id ASC, ic.component_id ASC"
)

_SELECT_PUBLIC_HOLDERS_COUNT_SQL = (
    "SELECT x.component_id, COUNT(DISTINCT x.user_id) AS holders_count "
    "FROM ("
    "    SELECT ii.user_id, ii.component_id "
    "    FROM inventory_items ii "
    "    WHERE ii.is_public = TRUE AND ii.user_id <> %s "
    "      AND ii.quantity > 0 AND ii.component_id IN ({placeholders}) "
    "    UNION ALL "
    "    SELECT ii.user_id, dc.component_id "
    "    FROM inventory_items ii "
    "    INNER JOIN devices dv ON dv.id = ii.device_id AND dv.deleted_at IS NULL "
    "    INNER JOIN device_components dc ON dc.device_id = ii.device_id AND dc.deleted_at IS NULL "
    "    WHERE ii.is_public = TRUE AND ii.user_id <> %s "
    "      AND ii.quantity > 0 AND dc.quantity > 0 AND dc.component_id IN ({placeholders})"
    ") x "
    "GROUP BY x.component_id"
)

_SELECT_ACTIVE_LISTINGS_COUNT_SQL = (
    "SELECT x.component_id, COUNT(DISTINCT x.listing_id) AS listings_count "
    "FROM ("
    "    SELECT l.id AS listing_id, l.component_id AS component_id "
    "    FROM listings l "
    "    WHERE l.is_active = TRUE AND l.sold_at IS NULL "
    "      AND l.type IN ('give', 'sell', 'trade') "
    "      AND l.user_id <> %s AND l.component_id IN ({placeholders}) "
    "    UNION ALL "
    "    SELECT l.id AS listing_id, dc.component_id AS component_id "
    "    FROM listings l "
    "    INNER JOIN devices dv ON dv.id = l.device_id AND dv.deleted_at IS NULL "
    "    INNER JOIN device_components dc ON dc.device_id = l.device_id AND dc.deleted_at IS NULL "
    "    WHERE l.is_active = TRUE AND l.sold_at IS NULL "
    "      AND l.type IN ('give', 'sell', 'trade') "
    "      AND l.user_id <> %s AND dc.quantity > 0 AND dc.component_id IN ({placeholders})"
    ") x "
    "GROUP BY x.component_id"
)


def _placeholders(count: int) -> str:
    return ", ".join(["%s"] * count)


def _unique_ids(ids: Sequence[int]) -> list[int]:
    return list(dict.fromkeys(int(i) for i in ids))


def _dedupe_normalized_terms(terms: Sequence[str]) -> list[str]:
    return list(dict.fromkeys(norm for t in terms if (norm := normalize_term(t))))


def _row_to_component_info(row: Mapping[str, Any]) -> ComponentInfo:
    return ComponentInfo(
        id=int(row["id"]),
        part_number=row["part_number"],
        name=row["name"],
        manufacturer=row.get("manufacturer"),
        category=row.get("category"),
        description=row.get("description"),
        manufacturer_doc_url=row.get("manufacturer_doc_url"),
        alldatasheet_url=row.get("alldatasheet_url"),
        trust_points=int(row["trust_points"]),
    )


def _row_to_device_info(
    row: Mapping[str, Any],
    trade_names: list[str],
    components: list[DeviceComponentInfo],
) -> DeviceInfo:
    return DeviceInfo(
        id=int(row["id"]),
        manufacturer=row["manufacturer"],
        model=row["model"],
        category=row.get("category"),
        description=row.get("description"),
        manufacturer_doc_url=row.get("manufacturer_doc_url"),
        trust_points=int(row["trust_points"]),
        trade_names=trade_names,
        components=components,
    )


class MariaDBKnowledgeLookup:
    """Implementacja `AssistantKnowledgeLookup` i `InventoryKnowledgeLookup` oparta o MariaDB."""

    def __init__(
        self,
        *,
        pool: aiomysql.Pool | None = None,
        dsn: str | None = None,
        minsize: int = 1,
        maxsize: int = 5,
    ) -> None:
        if pool is None and dsn is None:
            raise ValueError("Wymagane jest podanie argumentu `pool` lub `dsn`.")

        self._pool: aiomysql.Pool | None = pool
        self._owns_pool = False
        self._closed = False
        self._minsize = minsize
        self._maxsize = maxsize
        self._lock = asyncio.Lock()
        self._conn_params: dict[str, Any] | None = (
            parse_mariadb_url(dsn) if pool is None and dsn is not None else None
        )

    @classmethod
    def from_url(
        cls, dsn: str, *, minsize: int = 1, maxsize: int = 5
    ) -> "MariaDBKnowledgeLookup":
        """Tworzy instancję `MariaDBKnowledgeLookup` z URL-a połączenia MariaDB."""
        return cls(dsn=dsn, minsize=minsize, maxsize=maxsize)

    async def get_pool(self) -> aiomysql.Pool:
        """Pula połączeń (współdzielona z indeksem wiedzy, żeby nie otwierać drugiej)."""
        return await self._get_pool()

    async def _get_pool(self) -> aiomysql.Pool:
        if self._closed:
            raise RuntimeError("Baza wiedzy MariaDB została już zamknięta.")
        if self._pool is not None:
            return self._pool
        async with self._lock:
            if self._closed:
                raise RuntimeError("Baza wiedzy MariaDB została już zamknięta.")
            if self._pool is None:
                if self._conn_params is None:
                    raise ValueError("Brak parametrów połączenia do utworzenia puli.")
                self._pool = await aiomysql.create_pool(
                    minsize=self._minsize,
                    maxsize=self._maxsize,
                    autocommit=True,
                    pool_recycle=1800,
                    connect_timeout=5,
                    init_command="SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci",
                    **self._conn_params,
                )
                self._owns_pool = True
        return self._pool

    async def aclose(self) -> None:
        """Zamyka pulę połączeń, jeśli została utworzona przez tę instancję."""
        async with self._lock:
            self._closed = True
            if self._pool is not None and self._owns_pool:
                pool = self._pool
                self._pool = None
                self._owns_pool = False
                pool.close()
                await pool.wait_closed()

    async def _load_device_relations(
        self, cur: Any, device_ids: Sequence[int]
    ) -> tuple[dict[int, list[str]], dict[int, list[DeviceComponentInfo]]]:
        trade_names_by_dev: dict[int, list[str]] = defaultdict(list)
        components_by_dev: dict[int, list[DeviceComponentInfo]] = defaultdict(list)
        if not device_ids:
            return trade_names_by_dev, components_by_dev

        ph = _placeholders(len(device_ids))
        params = tuple(device_ids)

        await cur.execute(_SELECT_DEVICE_TRADE_NAMES_SQL.format(placeholders=ph), params)
        for row in await cur.fetchall():
            trade_names_by_dev[int(row["device_id"])].append(row["trade_name"])

        await cur.execute(_SELECT_DEVICE_COMPONENTS_SQL.format(placeholders=ph), params)
        for row in await cur.fetchall():
            components_by_dev[int(row["device_id"])].append(
                DeviceComponentInfo(
                    component=_row_to_component_info(row),
                    quantity=int(row["quantity"]),
                )
            )
        return trade_names_by_dev, components_by_dev

    async def get_component(self, component_id: int) -> ComponentInfo | None:
        """Zwraca aktywny komponent o podanym ID lub `None`."""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(_SELECT_COMPONENT_BY_ID_SQL, (int(component_id),))
                row = await cur.fetchone()
        return _row_to_component_info(row) if row is not None else None

    async def get_device(self, device_id: int) -> DeviceInfo | None:
        """Zwraca aktywne urządzenie o podanym ID wraz z nazwami handlowymi i komponentami."""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(_SELECT_DEVICE_BY_ID_SQL, (int(device_id),))
                row = await cur.fetchone()
                if row is None:
                    return None
                did = int(row["id"])
                trade_names_by_dev, components_by_dev = await self._load_device_relations(cur, [did])
        return _row_to_device_info(row, trade_names_by_dev[did], components_by_dev[did])

    async def get_components_by_ids(self, ids: Sequence[int]) -> list[ComponentInfo]:
        """Aktywne komponenty po `PRIMARY KEY`, w kolejności podanych ID."""
        wanted = _unique_ids(ids)
        if not wanted:
            return []
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(
                    _SELECT_COMPONENTS_BY_IDS_SQL.format(placeholders=_placeholders(len(wanted))),
                    tuple(wanted),
                )
                rows = await cur.fetchall()
        by_id = {int(r["id"]): _row_to_component_info(r) for r in rows}
        return [by_id[i] for i in wanted if i in by_id]

    async def get_devices_by_ids(self, ids: Sequence[int]) -> list[DeviceInfo]:
        """Aktywne urządzenia po `PRIMARY KEY` z nazwami handlowymi i BOM-em."""
        wanted = _unique_ids(ids)
        if not wanted:
            return []
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(
                    _SELECT_DEVICES_BY_IDS_SQL.format(placeholders=_placeholders(len(wanted))),
                    tuple(wanted),
                )
                rows = await cur.fetchall()
                if not rows:
                    return []
                found = [int(r["id"]) for r in rows]
                trade_names_by_dev, components_by_dev = await self._load_device_relations(
                    cur, found
                )
        by_id = {
            int(r["id"]): _row_to_device_info(
                r, trade_names_by_dev[int(r["id"])], components_by_dev[int(r["id"])]
            )
            for r in rows
        }
        return [by_id[i] for i in wanted if i in by_id]

    async def get_instructions_by_ids(self, ids: Sequence[int]) -> list[InstructionInfo]:
        """Aktywne instrukcje po `PRIMARY KEY` z ID wymaganych komponentów."""
        wanted = _unique_ids(ids)
        if not wanted:
            return []
        ph = _placeholders(len(wanted))
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(_SELECT_INSTRUCTIONS_BY_IDS_SQL.format(placeholders=ph), tuple(wanted))
                rows = await cur.fetchall()
                if not rows:
                    return []
                found = [int(r["id"]) for r in rows]
                await cur.execute(
                    _SELECT_INSTRUCTION_COMPONENTS_SQL.format(
                        placeholders=_placeholders(len(found))
                    ),
                    tuple(found),
                )
                comp_rows = await cur.fetchall()
        comp_ids_by_instr: dict[int, list[int]] = defaultdict(list)
        for row in comp_rows:
            comp_ids_by_instr[int(row["instruction_id"])].append(int(row["component_id"]))
        by_id = {
            int(r["id"]): InstructionInfo(
                id=int(r["id"]),
                title=r["title"],
                content=r["content"],
                component_ids=comp_ids_by_instr[int(r["id"])],
            )
            for r in rows
        }
        return [by_id[i] for i in wanted if i in by_id]

    async def search_components(
        self,
        terms: Sequence[str],
        limit: int,
        *,
        stems: Sequence[str] = (),
        categories: Sequence[str] = (),
    ) -> list[ComponentInfo]:
        """Wyszukuje komponenty po numerze części / nazwie, a potem po kategorii i rdzeniach.

        Kolejność: dokładny `part_number`, podciąg `part_number`/`name`, prefiks numeru,
        kategoria lub rdzeń w `category`/`name`, rdzeń w `description`.
        """
        keys = _dedupe_normalized_terms(terms)
        words = clean_stems(stems)
        wanted_categories = clean_stems(categories)
        if (not keys and not words and not wanted_categories) or limit <= 0:
            return []

        direct_params: list[Any] = []
        for k in keys:
            direct_params.extend((k, k))
        prefix_params: list[Any] = []
        for k in keys:
            prefix_params.extend((MIN_NAME_MATCH_CHARS, k))

        exact_sql = " OR ".join(f"{_NORM_PART} = %s" for _ in keys) or "FALSE"
        direct_sql = (
            " OR ".join(
                f"(INSTR({_NORM_PART}, %s) > 0 OR INSTR({_NORM_NAME}, %s) > 0)" for _ in keys
            )
            or "FALSE"
        )
        prefix_sql = (
            " OR ".join(
                f"(CHAR_LENGTH({_NORM_PART}) >= %s "
                f"AND LEFT(%s, CHAR_LENGTH({_NORM_PART})) = {_NORM_PART})"
                for _ in keys
            )
            or "FALSE"
        )
        category_sql = (
            f"LOWER(COALESCE(category, '')) IN ({_placeholders(len(wanted_categories))})"
            if wanted_categories
            else "FALSE"
        )
        stem_name_sql, stem_name_params = _any_stem_sql(("category", "name"), words)
        stem_desc_sql, stem_desc_params = _any_stem_sql(("description",), words)
        word_sql = f"({category_sql} OR {stem_name_sql})"
        word_params = [*wanted_categories, *stem_name_params]

        sql = (
            "SELECT id, part_number, name, manufacturer, category, description, "
            "manufacturer_doc_url, alldatasheet_url, trust_points "
            "FROM components "
            f"WHERE deleted_at IS NULL AND (({direct_sql}) OR ({prefix_sql}) "
            f"OR {word_sql} OR {stem_desc_sql}) "
            f"ORDER BY CASE WHEN ({exact_sql}) THEN 0 WHEN ({direct_sql}) THEN 1 "
            f"WHEN ({prefix_sql}) THEN 2 WHEN {word_sql} THEN 3 ELSE 4 END ASC, "
            "trust_points DESC, id ASC "
            "LIMIT %s"
        )
        params = tuple(
            [
                *direct_params,
                *prefix_params,
                *word_params,
                *stem_desc_params,
                *keys,
                *direct_params,
                *prefix_params,
                *word_params,
                int(limit),
            ]
        )

        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(sql, params)
                rows = await cur.fetchall()
        return [_row_to_component_info(row) for row in rows]

    async def search_devices(
        self, terms: Sequence[str], limit: int, *, text: str = "", stems: Sequence[str] = ()
    ) -> list[DeviceInfo]:
        """Wyszukuje urządzenia po terminach, wystąpieniu nazwy w `text` i rdzeniach słów.

        Kolejność: najdłuższa nazwa z `text`, terminy, rdzeń w kategorii/nazwach, rdzeń w opisie.
        """
        keys = _dedupe_normalized_terms(terms)
        words = clean_stems(stems)
        haystack = normalize_term(text)
        use_haystack = len(haystack) >= MIN_NAME_MATCH_CHARS
        if (not keys and not use_haystack and not words) or limit <= 0:
            return []

        where_clauses: list[str] = []
        where_params: list[Any] = []
        key_clauses: list[str] = []
        key_params: list[Any] = []
        for k in keys:
            key_clauses.append(f"(INSTR({_NORM_MODEL}, %s) > 0 OR INSTR({_NORM_TN}, %s) > 0)")
            key_params.extend((k, k))
        where_clauses.extend(key_clauses)
        where_params.extend(key_params)

        stem_name_sql, stem_name_params = _any_stem_sql(
            ("d.category", "d.manufacturer", "d.model", "tn.trade_name"), words
        )
        stem_desc_sql, stem_desc_params = _any_stem_sql(("d.description",), words)
        if words:
            where_clauses.extend((stem_name_sql, stem_desc_sql))
            where_params.extend((*stem_name_params, *stem_desc_params))
        key_sql = " OR ".join(key_clauses) or "FALSE"
        hit_tier_expr = (
            f"MIN(CASE WHEN ({key_sql}) THEN 0 WHEN {stem_name_sql} THEN 1 "
            f"WHEN {stem_desc_sql} THEN 2 ELSE 0 END) AS hit_tier"
        )
        tier_params = [*key_params, *stem_name_params, *stem_desc_params]

        select_params: list[Any] = []
        if use_haystack:
            match_len_expr = (
                "MAX(GREATEST("
                f"CASE WHEN CHAR_LENGTH({_NORM_MODEL}) >= %s AND INSTR(%s, {_NORM_MODEL}) > 0 "
                f"THEN CHAR_LENGTH({_NORM_MODEL}) ELSE 0 END, "
                f"CASE WHEN CHAR_LENGTH({_NORM_MFG_MODEL}) >= %s AND INSTR(%s, {_NORM_MFG_MODEL}) > 0 "
                f"THEN CHAR_LENGTH({_NORM_MFG_MODEL}) ELSE 0 END, "
                f"CASE WHEN CHAR_LENGTH({_NORM_TN}) >= %s AND INSTR(%s, {_NORM_TN}) > 0 "
                f"THEN CHAR_LENGTH({_NORM_TN}) ELSE 0 END"
                ")) AS match_len"
            )
            select_params.extend(
                (
                    MIN_NAME_MATCH_CHARS,
                    haystack,
                    MIN_NAME_MATCH_CHARS,
                    haystack,
                    MIN_NAME_MATCH_CHARS,
                    haystack,
                )
            )
            where_clauses.extend(
                (
                    f"(CHAR_LENGTH({_NORM_MODEL}) >= %s AND INSTR(%s, {_NORM_MODEL}) > 0)",
                    f"(CHAR_LENGTH({_NORM_MFG_MODEL}) >= %s AND INSTR(%s, {_NORM_MFG_MODEL}) > 0)",
                    f"(CHAR_LENGTH({_NORM_TN}) >= %s AND INSTR(%s, {_NORM_TN}) > 0)",
                )
            )
            where_params.extend(
                (
                    MIN_NAME_MATCH_CHARS,
                    haystack,
                    MIN_NAME_MATCH_CHARS,
                    haystack,
                    MIN_NAME_MATCH_CHARS,
                    haystack,
                )
            )
        else:
            match_len_expr = "0 AS match_len"

        where_sql = " OR ".join(where_clauses)
        sql = (
            "SELECT d.id, d.manufacturer, d.model, d.category, d.description, "
            f"d.manufacturer_doc_url, d.trust_points, {match_len_expr}, {hit_tier_expr} "
            "FROM devices d "
            "LEFT JOIN device_trade_names tn ON tn.device_id = d.id AND tn.deleted_at IS NULL "
            f"WHERE d.deleted_at IS NULL AND ({where_sql}) "
            "GROUP BY d.id, d.manufacturer, d.model, d.category, d.description, "
            "d.manufacturer_doc_url, d.trust_points "
            "ORDER BY match_len DESC, hit_tier ASC, d.trust_points DESC, d.id ASC "
            "LIMIT %s"
        )
        params = tuple([*select_params, *tier_params, *where_params, int(limit)])

        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(sql, params)
                device_rows = await cur.fetchall()
                if not device_rows:
                    return []
                device_ids = [int(row["id"]) for row in device_rows]
                trade_names_by_dev, components_by_dev = await self._load_device_relations(
                    cur, device_ids
                )

        return [
            _row_to_device_info(
                row,
                trade_names_by_dev[int(row["id"])],
                components_by_dev[int(row["id"])],
            )
            for row in device_rows
        ]

    async def find_instructions(
        self, component_ids: Sequence[int], limit: int, *, stems: Sequence[str] = ()
    ) -> list[InstructionInfo]:
        """Zwraca aktywne instrukcje wymagające któregoś z komponentów albo z rdzeniem
        w tytule lub treści (najpierw po komponentach, potem tytuł, potem treść)."""
        ids = list(dict.fromkeys(int(cid) for cid in component_ids))
        words = clean_stems(stems)
        if (not ids and not words) or limit <= 0:
            return []

        has_component_sql = (
            _INSTRUCTION_HAS_COMPONENT_SQL.format(placeholders=_placeholders(len(ids)))
            if ids
            else "FALSE"
        )
        title_sql, title_params = _any_stem_sql(("i.title",), words)
        content_sql, content_params = _any_stem_sql(("i.content",), words)
        sql = (
            "SELECT i.id, i.title, i.content "
            "FROM instructions i "
            f"WHERE i.deleted_at IS NULL AND ({has_component_sql} OR {title_sql} OR {content_sql}) "
            f"ORDER BY CASE WHEN {has_component_sql} THEN 0 WHEN {title_sql} THEN 1 ELSE 2 END ASC, "
            "i.id ASC "
            "LIMIT %s"
        )
        params = (*ids, *title_params, *content_params, *ids, *title_params, int(limit))
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(sql, params)
                instr_rows = await cur.fetchall()
                if not instr_rows:
                    return []

                instr_ids = [int(row["id"]) for row in instr_rows]
                comp_sql = _SELECT_INSTRUCTION_COMPONENTS_SQL.format(
                    placeholders=_placeholders(len(instr_ids))
                )
                await cur.execute(comp_sql, tuple(instr_ids))
                comp_rows = await cur.fetchall()

        comp_ids_by_instr: dict[int, list[int]] = defaultdict(list)
        for row in comp_rows:
            comp_ids_by_instr[int(row["instruction_id"])].append(int(row["component_id"]))

        return [
            InstructionInfo(
                id=int(row["id"]),
                title=row["title"],
                content=row["content"],
                component_ids=comp_ids_by_instr[int(row["id"])],
            )
            for row in instr_rows
        ]

    async def resolve_user_id(self, username: str) -> int | None:
        """Rozwiązuje nazwę użytkownika do jego ID w tabeli `users`."""
        cleaned = username.strip()
        if not cleaned:
            return None

        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(_SELECT_USER_ID_SQL, (cleaned,))
                row = await cur.fetchone()
        return int(row["id"]) if row is not None else None

    async def get_user_inventory_summary(
        self, user_id: int, limit: int = 8
    ) -> UserInventorySummary | None:
        """Zwraca zapas użytkownika (luzem + z urządzeń) oraz projekty 100% i prawie wykonalne."""
        uid = int(user_id)
        if uid <= 0:
            return None

        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(_SELECT_USER_EXISTS_SQL, (uid,))
                if await cur.fetchone() is None:
                    return None

                await cur.execute(_SELECT_USER_INVENTORY_SQL, (uid, uid))
                inv_rows = await cur.fetchall()

                items, owned = _aggregate_inventory(inv_rows)
                if limit <= 0 or not owned:
                    return UserInventorySummary(user_id=uid, items=items)

                await cur.execute(_SELECT_ACTIVE_INSTRUCTION_REQUIREMENTS_SQL)
                req_rows = await cur.fetchall()
                if not req_rows:
                    return UserInventorySummary(user_id=uid, items=items)

                buildable_100, almost_candidates = _partition_instructions(req_rows, owned)
                buildable_100 = buildable_100[:limit]
                almost_candidates = almost_candidates[:limit]

                missing_cids = sorted(
                    {
                        m["component_id"]
                        for cand in almost_candidates
                        for m in cand["missing"]
                    }
                )
                holders_counts, listings_counts = await _load_supply_counts(
                    cur, uid, missing_cids
                )

        almost_buildable = [
            BuildableProjectInfo(
                instruction_id=cand["instruction_id"],
                title=cand["title"],
                content=cand["content"],
                missing_components=[
                    MissingComponentInfo(
                        component_id=m["component_id"],
                        part_number=m["part_number"],
                        name=m["name"],
                        required_qty=m["required_qty"],
                        owned_qty=m["owned_qty"],
                        missing_qty=m["missing_qty"],
                        public_holders_count=holders_counts.get(m["component_id"], 0),
                        active_listings_count=listings_counts.get(m["component_id"], 0),
                    )
                    for m in cand["missing"]
                ],
            )
            for cand in almost_candidates
        ]

        return UserInventorySummary(
            user_id=uid,
            items=items,
            buildable_100=buildable_100,
            almost_buildable=almost_buildable,
        )


def _aggregate_inventory(
    inv_rows: Sequence[Mapping[str, Any]],
) -> tuple[list[UserInventoryItemInfo], dict[int, int]]:
    owned: dict[int, int] = defaultdict(int)
    grouped: dict[tuple[int, str | None], dict[str, Any]] = {}
    for row in inv_rows:
        qty = int(row["quantity"])
        if qty <= 0:
            continue
        cid = int(row["component_id"])
        from_device = row["from_device"] or None
        owned[cid] += qty
        key = (cid, from_device)
        if key not in grouped:
            grouped[key] = {
                "part_number": row["part_number"],
                "name": row["name"],
                "quantity": qty,
                "from_device": from_device,
            }
        else:
            grouped[key]["quantity"] += qty

    sorted_entries = sorted(
        grouped.items(),
        key=lambda kv: (kv[0][1] is not None, kv[0][1] or "", kv[1]["part_number"], kv[0][0]),
    )
    items = [UserInventoryItemInfo(**entry) for _, entry in sorted_entries]
    return items, dict(owned)


def _partition_instructions(
    req_rows: Sequence[Mapping[str, Any]],
    owned: Mapping[int, int],
) -> tuple[list[BuildableProjectInfo], list[dict[str, Any]]]:
    by_instruction: dict[int, dict[str, Any]] = {}
    for row in req_rows:
        iid = int(row["instruction_id"])
        entry = by_instruction.get(iid)
        if entry is None:
            entry = {
                "instruction_id": iid,
                "title": row["title"],
                "content": row["content"],
                "reqs": [],
            }
            by_instruction[iid] = entry
        entry["reqs"].append(
            {
                "component_id": int(row["component_id"]),
                "part_number": row["part_number"],
                "name": row["name"],
                "required_qty": int(row["required_qty"]),
            }
        )

    buildable_100: list[BuildableProjectInfo] = []
    almost_candidates: list[dict[str, Any]] = []

    for entry in by_instruction.values():
        reqs = entry["reqs"]
        if not reqs:
            continue
        missing: list[dict[str, Any]] = []
        has_any_owned = False
        for req in reqs:
            cid = req["component_id"]
            req_qty = req["required_qty"]
            owned_qty = owned.get(cid, 0)
            if owned_qty > 0:
                has_any_owned = True
            if owned_qty < req_qty:
                missing.append(
                    {
                        "component_id": cid,
                        "part_number": req["part_number"],
                        "name": req["name"],
                        "required_qty": req_qty,
                        "owned_qty": owned_qty,
                        "missing_qty": req_qty - owned_qty,
                    }
                )

        if not missing:
            buildable_100.append(
                BuildableProjectInfo(
                    instruction_id=entry["instruction_id"],
                    title=entry["title"],
                    content=entry["content"],
                )
            )
        elif 1 <= len(missing) <= 2 and has_any_owned:
            satisfied_ratio = (len(reqs) - len(missing)) / len(reqs)
            total_missing_qty = sum(m["missing_qty"] for m in missing)
            almost_candidates.append(
                {
                    "instruction_id": entry["instruction_id"],
                    "title": entry["title"],
                    "content": entry["content"],
                    "missing": missing,
                    "_sort_key": (
                        len(missing),
                        -satisfied_ratio,
                        total_missing_qty,
                        entry["instruction_id"],
                    ),
                }
            )

    almost_candidates.sort(key=lambda item: item["_sort_key"])
    return buildable_100, almost_candidates


async def _load_supply_counts(
    cur: Any, user_id: int, missing_cids: Sequence[int]
) -> tuple[dict[int, int], dict[int, int]]:
    if not missing_cids:
        return {}, {}

    ph = _placeholders(len(missing_cids))
    cids = tuple(missing_cids)
    params = (user_id, *cids, user_id, *cids)

    await cur.execute(_SELECT_PUBLIC_HOLDERS_COUNT_SQL.format(placeholders=ph), params)
    holders_counts = {
        int(row["component_id"]): int(row["holders_count"]) for row in await cur.fetchall()
    }

    await cur.execute(_SELECT_ACTIVE_LISTINGS_COUNT_SQL.format(placeholders=ph), params)
    listings_counts = {
        int(row["component_id"]): int(row["listings_count"]) for row in await cur.fetchall()
    }
    return holders_counts, listings_counts
