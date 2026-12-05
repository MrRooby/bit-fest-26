"""Warstwa odczytu katalogu komponentów i urządzeń z MariaDB (zgodna z DB.md)."""

import asyncio
from collections.abc import Mapping
from typing import Any
from urllib.parse import unquote, urlparse

import aiomysql

from app.modules.identification.catalog import (
    ComponentMatch,
    DeviceMatch,
    KnownDeviceComponent,
)

_SUPPORTED_SCHEMES = frozenset({"mysql", "mariadb", "mysql+aiomysql"})

_SELECT_COMPONENT_WITH_MANUFACTURER_SQL = (
    "SELECT id, part_number, name, manufacturer, category, "
    "manufacturer_doc_url, alldatasheet_url, trust_points "
    "FROM components "
    "WHERE deleted_at IS NULL AND part_number = %s AND manufacturer = %s "
    "ORDER BY trust_points DESC, id ASC "
    "LIMIT 1"
)

_SELECT_COMPONENT_BY_PART_SQL = (
    "SELECT id, part_number, name, manufacturer, category, "
    "manufacturer_doc_url, alldatasheet_url, trust_points "
    "FROM components "
    "WHERE deleted_at IS NULL AND part_number = %s "
    "ORDER BY trust_points DESC, id ASC "
    "LIMIT 1"
)

_SELECT_DEVICE_DIRECT_SQL = (
    "SELECT id, manufacturer, model, category, "
    "manufacturer_doc_url, trust_points "
    "FROM devices "
    "WHERE deleted_at IS NULL AND manufacturer = %s AND model = %s "
    "ORDER BY trust_points DESC, id ASC "
    "LIMIT 1"
)

_SELECT_DEVICE_TRADE_NAMES_SQL_TEMPLATE = (
    "SELECT d.id, d.manufacturer, d.model, d.category, "
    "d.manufacturer_doc_url, d.trust_points "
    "FROM device_trade_names tn "
    "INNER JOIN devices d ON d.id = tn.device_id "
    "WHERE tn.deleted_at IS NULL AND d.deleted_at IS NULL "
    "AND tn.trade_name IN ({placeholders}) "
    "ORDER BY d.trust_points DESC, d.id ASC "
    "LIMIT 1"
)

_SELECT_DEVICE_COMPONENTS_SQL = (
    "SELECT c.id AS component_id, c.part_number, c.name, c.manufacturer, "
    "c.category, dc.quantity, c.trust_points "
    "FROM device_components dc "
    "INNER JOIN components c ON c.id = dc.component_id "
    "WHERE dc.deleted_at IS NULL AND c.deleted_at IS NULL AND dc.device_id = %s "
    "ORDER BY c.trust_points DESC, c.id ASC"
)

_SELECT_COMPONENT_BY_ID_SQL = (
    "SELECT id, part_number, name, manufacturer, category, "
    "manufacturer_doc_url, alldatasheet_url, trust_points "
    "FROM components "
    "WHERE deleted_at IS NULL AND id = %s "
    "LIMIT 1"
)

_SELECT_DEVICE_BY_ID_SQL = (
    "SELECT id, manufacturer, model, category, "
    "manufacturer_doc_url, trust_points "
    "FROM devices "
    "WHERE deleted_at IS NULL AND id = %s "
    "LIMIT 1"
)


def parse_mariadb_url(url: str) -> dict[str, Any]:
    """Parsuje URL połączenia MariaDB/MySQL do parametrów dla `aiomysql.create_pool`."""
    if not url or not url.strip():
        raise ValueError("URL połączenia z MariaDB nie może być pusty.")

    parsed = urlparse(url.strip())
    if parsed.scheme not in _SUPPORTED_SCHEMES:
        raise ValueError(
            f"Nieobsługiwany schemat URL bazy danych: {parsed.scheme!r}. "
            "Oczekiwano jednego z: mysql, mariadb, mysql+aiomysql."
        )

    host = parsed.hostname
    if not host:
        raise ValueError("Brak nazwy hosta w URL połączenia z MariaDB.")

    db_path = parsed.path.lstrip("/")
    if not db_path or "/" in db_path:
        raise ValueError("Brak poprawnej nazwy bazy danych w URL połączenia z MariaDB.")
    db = unquote(db_path)
    if not db:
        raise ValueError("Brak nazwy bazy danych w URL połączenia z MariaDB.")

    port = parsed.port if parsed.port is not None else 3306
    user = unquote(parsed.username) if parsed.username is not None else None
    password = unquote(parsed.password) if parsed.password is not None else ""

    return {
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "db": db,
        "charset": "utf8mb4",
    }


def _clean_text(value: str | None) -> str:
    return value.strip() if value is not None else ""


def _row_to_component_match(row: Mapping[str, Any]) -> ComponentMatch:
    return ComponentMatch(
        id=int(row["id"]),
        part_number=row["part_number"],
        name=row["name"],
        manufacturer=row["manufacturer"],
        category=row["category"],
        manufacturer_doc_url=row["manufacturer_doc_url"],
        alldatasheet_url=row["alldatasheet_url"],
        trust_points=int(row["trust_points"]),
    )


def _row_to_known_component(row: Mapping[str, Any]) -> KnownDeviceComponent:
    return KnownDeviceComponent(
        component_id=int(row["component_id"]),
        part_number=row["part_number"],
        name=row["name"],
        manufacturer=row["manufacturer"],
        category=row["category"],
        quantity=int(row["quantity"]),
        trust_points=int(row["trust_points"]),
    )


class MariaDBCatalogLookup:
    """Implementacja `CatalogLookup` (wyłącznie odczyt) korzystająca z MariaDB."""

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
    ) -> "MariaDBCatalogLookup":
        """Tworzy instancję `MariaDBCatalogLookup` z URL-a połączenia MariaDB."""
        return cls(dsn=dsn, minsize=minsize, maxsize=maxsize)

    async def _get_pool(self) -> aiomysql.Pool:
        if self._closed:
            raise RuntimeError("Katalog MariaDB został już zamknięty.")
        if self._pool is not None:
            return self._pool
        async with self._lock:
            if self._closed:
                raise RuntimeError("Katalog MariaDB został już zamknięty.")
            if self._pool is None:
                if self._conn_params is None:
                    raise ValueError("Brak parametrów połączenia do utworzenia puli.")
                self._pool = await aiomysql.create_pool(
                    minsize=self._minsize,
                    maxsize=self._maxsize,
                    autocommit=True,
                    pool_recycle=1800,
                    connect_timeout=5,
                    init_command="SET SESSION TRANSACTION READ ONLY",
                    **self._conn_params,
                )
                self._owns_pool = True
        return self._pool

    async def get_pool(self) -> aiomysql.Pool:
        """Zwraca współdzieloną pulę połączeń MariaDB (spójne z `MariaDBKnowledgeLookup`)."""
        return await self._get_pool()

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

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        """Wyszukuje pojedynczy najlepszy rekord komponentu po oznaczeniu katalogowym."""
        cleaned_part = _clean_text(part_number)
        if not cleaned_part:
            return None
        cleaned_manufacturer = _clean_text(manufacturer)

        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                row: dict[str, Any] | None = None
                if cleaned_manufacturer:
                    await cur.execute(
                        _SELECT_COMPONENT_WITH_MANUFACTURER_SQL,
                        (cleaned_part, cleaned_manufacturer),
                    )
                    row = await cur.fetchone()

                if row is None:
                    await cur.execute(_SELECT_COMPONENT_BY_PART_SQL, (cleaned_part,))
                    row = await cur.fetchone()

        return _row_to_component_match(row) if row is not None else None

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        """Wyszukuje urządzenie po `(manufacturer, model)` lub po `device_trade_names`."""
        cleaned_manufacturer = _clean_text(manufacturer)
        cleaned_model = _clean_text(model)
        if not cleaned_model:
            return None

        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                device_row: dict[str, Any] | None = None
                if cleaned_manufacturer:
                    await cur.execute(
                        _SELECT_DEVICE_DIRECT_SQL,
                        (cleaned_manufacturer, cleaned_model),
                    )
                    device_row = await cur.fetchone()

                if device_row is None:
                    candidates = [cleaned_model]
                    if cleaned_manufacturer:
                        candidates.append(f"{cleaned_manufacturer} {cleaned_model}")
                    placeholders = ", ".join(["%s"] * len(candidates))
                    sql = _SELECT_DEVICE_TRADE_NAMES_SQL_TEMPLATE.format(
                        placeholders=placeholders
                    )
                    await cur.execute(sql, tuple(candidates))
                    device_row = await cur.fetchone()

                if device_row is None:
                    return None

                device_id = int(device_row["id"])
                await cur.execute(_SELECT_DEVICE_COMPONENTS_SQL, (device_id,))
                component_rows = await cur.fetchall()

        known_components = [_row_to_known_component(row) for row in component_rows]
        return DeviceMatch(
            id=device_id,
            manufacturer=device_row["manufacturer"],
            model=device_row["model"],
            category=device_row["category"],
            manufacturer_doc_url=device_row["manufacturer_doc_url"],
            trust_points=int(device_row["trust_points"]),
            known_components=known_components,
        )

    async def get_component_by_id(self, component_id: int) -> ComponentMatch | None:
        """Pobiera pojedynczy rekord komponentu po kluczu głównym."""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(_SELECT_COMPONENT_BY_ID_SQL, (component_id,))
                row = await cur.fetchone()
        return _row_to_component_match(row) if row is not None else None

    async def get_device_by_id(self, device_id: int) -> DeviceMatch | None:
        """Pobiera urządzenie po ID wraz z powiązanymi komponentami z `device_components`."""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(_SELECT_DEVICE_BY_ID_SQL, (device_id,))
                device_row = await cur.fetchone()
                if device_row is None:
                    return None
                await cur.execute(_SELECT_DEVICE_COMPONENTS_SQL, (device_id,))
                component_rows = await cur.fetchall()

        known_components = [_row_to_known_component(row) for row in component_rows]
        return DeviceMatch(
            id=int(device_row["id"]),
            manufacturer=device_row["manufacturer"],
            model=device_row["model"],
            category=device_row["category"],
            manufacturer_doc_url=device_row["manufacturer_doc_url"],
            trust_points=int(device_row["trust_points"]),
            known_components=known_components,
        )
