"""Testy jednostkowe i integracyjne dla `MariaDBCatalogLookup`."""

import asyncio
import inspect
import os
from pathlib import Path
from typing import Any

import aiomysql
import pytest

from app.modules.identification.catalog import CatalogLookup
from app.modules.identification.mariadb_catalog import (
    MariaDBCatalogLookup,
    parse_mariadb_url,
)

SCHEMA_PATH = Path(__file__).parent / "fixtures" / "schema_vlm_subset.sql"


class _FakeCursor:
    def __init__(self, responses: list[Any], executed: list[tuple[str, tuple[Any, ...]]]) -> None:
        self._responses = responses
        self._executed = executed
        self._current: Any = None

    async def __aenter__(self) -> "_FakeCursor":
        return self

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        return None

    async def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
        self._executed.append((sql, params))
        self._current = self._responses.pop(0) if self._responses else None

    async def fetchone(self) -> Any:
        return self._current

    async def fetchall(self) -> list[Any]:
        return list(self._current) if self._current is not None else []


class _FakeConnection:
    def __init__(
        self,
        responses: list[Any],
        executed: list[tuple[str, tuple[Any, ...]]],
        cursor_classes: list[Any],
    ) -> None:
        self._responses = responses
        self._executed = executed
        self._cursor_classes = cursor_classes

    async def __aenter__(self) -> "_FakeConnection":
        return self

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        return None

    def cursor(self, cursorclass: Any = None) -> _FakeCursor:
        self._cursor_classes.append(cursorclass)
        return _FakeCursor(self._responses, self._executed)


class _FakePool:
    def __init__(self, responses: list[Any]) -> None:
        self._responses = list(responses)
        self.executed: list[tuple[str, tuple[Any, ...]]] = []
        self.cursor_classes: list[Any] = []
        self.closed = False
        self.wait_closed_called = False

    def acquire(self) -> _FakeConnection:
        return _FakeConnection(self._responses, self.executed, self.cursor_classes)

    def close(self) -> None:
        self.closed = True

    async def wait_closed(self) -> None:
        self.wait_closed_called = True


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        (
            "mysql://root:secret@localhost/elektro",
            {
                "host": "localhost",
                "port": 3306,
                "user": "root",
                "password": "secret",
                "db": "elektro",
                "charset": "utf8mb4",
            },
        ),
        (
            "mariadb://user%40dom:p%40ss%3Aword%2F1@db.internal:3307/app_db",
            {
                "host": "db.internal",
                "port": 3307,
                "user": "user@dom",
                "password": "p@ss:word/1",
                "db": "app_db",
                "charset": "utf8mb4",
            },
        ),
        (
            "mysql+aiomysql://reader@127.0.0.1/catalog",
            {
                "host": "127.0.0.1",
                "port": 3306,
                "user": "reader",
                "password": "",
                "db": "catalog",
                "charset": "utf8mb4",
            },
        ),
    ],
)
def test_parse_mariadb_url_valid(url: str, expected: dict[str, Any]) -> None:
    assert parse_mariadb_url(url) == expected


@pytest.mark.parametrize(
    "bad_url",
    [
        "",
        "   ",
        "postgresql://user:pass@localhost:5432/elektro",
        "http://localhost/elektro",
        "mysql:///elektro",
        "mysql://user:pass@localhost:3306/",
        "mariadb://user:pass@localhost",
        "mysql://user:pass@localhost/db/extra",
    ],
)
def test_parse_mariadb_url_invalid_raises(bad_url: str) -> None:
    with pytest.raises(ValueError):
        parse_mariadb_url(bad_url)


def test_init_requires_pool_or_dsn() -> None:
    with pytest.raises(ValueError):
        MariaDBCatalogLookup()


def test_satisfies_catalog_lookup_protocol() -> None:
    pool = _FakePool([])
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]
    for method_name in ("find_component", "find_device"):
        assert callable(getattr(lookup, method_name))
        assert inspect.iscoroutinefunction(getattr(lookup, method_name))
        proto_params = list(inspect.signature(getattr(CatalogLookup, method_name)).parameters)[1:]
        impl_params = list(inspect.signature(getattr(lookup, method_name)).parameters)
        assert impl_params == proto_params


async def test_find_component_empty_part_number_skips_db() -> None:
    pool = _FakePool([])
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.find_component("   ", "ST") is None
    assert pool.executed == []


async def test_find_component_with_manufacturer_hit_and_sql_contract() -> None:
    pool = _FakePool(
        responses=[
            {
                "id": 7,
                "part_number": "LM7805",
                "name": "Stabilizator 5V",
                "manufacturer": "Texas Instruments",
                "category": "układ scalony",
                "manufacturer_doc_url": "https://ti.example/lm7805.pdf",
                "alldatasheet_url": "https://alldatasheet.example/lm7805",
                "is_verified": 1,
                "vote_count": 12,
            }
        ]
    )
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]

    match = await lookup.find_component(" LM7805 ", " Texas Instruments ")

    assert match is not None
    assert match.id == 7
    assert match.is_verified is True
    assert match.vote_count == 12
    assert pool.cursor_classes == [aiomysql.DictCursor]
    assert len(pool.executed) == 1
    sql, params = pool.executed[0]
    assert "deleted_at IS NULL" in sql
    assert "ORDER BY is_verified DESC, vote_count DESC, id ASC" in sql
    assert "part_number = %s AND manufacturer = %s" in sql
    assert params == ("LM7805", "Texas Instruments")


async def test_find_component_manufacturer_miss_falls_back_to_part_only() -> None:
    pool = _FakePool(
        responses=[
            None,
            {
                "id": 3,
                "part_number": "NE555",
                "name": "Timer 555",
                "manufacturer": "ST",
                "category": "układ scalony",
                "manufacturer_doc_url": None,
                "alldatasheet_url": None,
                "is_verified": 0,
                "vote_count": 5,
            },
        ]
    )
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]

    match = await lookup.find_component("NE555", "OnSemi")

    assert match is not None
    assert match.id == 3
    assert match.is_verified is False
    assert len(pool.executed) == 2
    assert pool.executed[0][1] == ("NE555", "OnSemi")
    sql_fallback, params_fallback = pool.executed[1]
    assert "deleted_at IS NULL" in sql_fallback
    assert "ORDER BY is_verified DESC, vote_count DESC, id ASC" in sql_fallback
    assert "manufacturer = %s" not in sql_fallback
    assert params_fallback == ("NE555",)


async def test_find_component_without_manufacturer_queries_part_only() -> None:
    pool = _FakePool(responses=[None])
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.find_component("UNKNOWN-1", "   ") is None
    assert len(pool.executed) == 1
    assert pool.executed[0][1] == ("UNKNOWN-1",)


async def test_find_device_direct_match_loads_known_components() -> None:
    pool = _FakePool(
        responses=[
            {
                "id": 42,
                "manufacturer": "TP-Link",
                "model": "TL-WR740N",
                "category": "router",
                "manufacturer_doc_url": "https://tplink.example/wr740n.pdf",
                "is_verified": 1,
                "vote_count": 9,
            },
            [
                {
                    "component_id": 10,
                    "part_number": "AR9331",
                    "name": "SoC Wi-Fi",
                    "manufacturer": "Qualcomm Atheros",
                    "category": "układ scalony",
                    "quantity": 1,
                    "is_verified": 1,
                }
            ],
        ]
    )
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]

    device = await lookup.find_device(" TP-Link ", " TL-WR740N ")

    assert device is not None
    assert device.id == 42
    assert device.is_verified is True
    assert len(device.known_components) == 1
    assert device.known_components[0].component_id == 10
    assert device.known_components[0].is_verified is True

    assert pool.cursor_classes == [aiomysql.DictCursor]
    assert len(pool.executed) == 2
    dev_sql, dev_params = pool.executed[0]
    comp_sql, comp_params = pool.executed[1]
    assert "deleted_at IS NULL" in dev_sql
    assert "ORDER BY is_verified DESC, vote_count DESC, id ASC" in dev_sql
    assert dev_params == ("TP-Link", "TL-WR740N")
    assert "dc.deleted_at IS NULL AND c.deleted_at IS NULL" in comp_sql
    assert "ORDER BY c.is_verified DESC, c.vote_count DESC, c.id ASC" in comp_sql
    assert comp_params == (42,)


async def test_find_device_falls_back_to_trade_names_with_both_candidates() -> None:
    pool = _FakePool(
        responses=[
            None,
            {
                "id": 55,
                "manufacturer": "TP-Link",
                "model": "Archer C7",
                "category": "router",
                "manufacturer_doc_url": None,
                "is_verified": 0,
                "vote_count": 4,
            },
            [],
        ]
    )
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]

    device = await lookup.find_device("TP-Link", "Archer C7 v2")

    assert device is not None
    assert device.id == 55
    assert device.known_components == []
    assert len(pool.executed) == 3

    tn_sql, tn_params = pool.executed[1]
    assert "tn.deleted_at IS NULL AND d.deleted_at IS NULL" in tn_sql
    assert "tn.trade_name IN (%s, %s)" in tn_sql
    assert "ORDER BY d.is_verified DESC, d.vote_count DESC, d.id ASC" in tn_sql
    assert tn_params == ("Archer C7 v2", "TP-Link Archer C7 v2")


async def test_find_device_without_manufacturer_queries_trade_name_only() -> None:
    pool = _FakePool(responses=[None])
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.find_device(None, "WR740N") is None
    assert len(pool.executed) == 1
    tn_sql, tn_params = pool.executed[0]
    assert "tn.trade_name IN (%s)" in tn_sql
    assert tn_params == ("WR740N",)


async def test_find_device_empty_model_skips_db() -> None:
    pool = _FakePool([])
    lookup = MariaDBCatalogLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.find_device("TP-Link", "  ") is None
    assert await lookup.find_device(None, None) is None
    assert pool.executed == []


async def test_aclose_respects_pool_ownership_and_lazy_init_lock(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 1. Wstrzyknięty pool nie jest zamykany przez aclose().
    injected_pool = _FakePool([])
    injected_lookup = MariaDBCatalogLookup(pool=injected_pool)  # type: ignore[arg-type]
    await injected_lookup.aclose()
    assert injected_pool.closed is False
    assert injected_pool.wait_closed_called is False

    # 2. Leniwe tworzenie poola z DSN jest chronione lockiem i zamykane przez aclose().
    created_pools: list[_FakePool] = []
    create_calls: list[dict[str, Any]] = []

    async def fake_create_pool(**kwargs: Any) -> _FakePool:
        create_calls.append(kwargs)
        await asyncio.sleep(0.01)
        fake_pool = _FakePool([None, None])
        created_pools.append(fake_pool)
        return fake_pool

    monkeypatch.setattr(aiomysql, "create_pool", fake_create_pool)

    owned_lookup = MariaDBCatalogLookup.from_url(
        "mariadb://u:p@db.local:3308/elektro", minsize=2, maxsize=6
    )
    res_a, res_b = await asyncio.gather(
        owned_lookup.find_component("NE555"),
        owned_lookup.find_component("LM7805"),
    )
    assert res_a is None
    assert res_b is None
    assert len(create_calls) == 1
    assert create_calls[0]["host"] == "db.local"
    assert create_calls[0]["port"] == 3308
    assert create_calls[0]["minsize"] == 2
    assert create_calls[0]["maxsize"] == 6
    assert create_calls[0]["autocommit"] is True
    assert create_calls[0]["pool_recycle"] == 1800
    assert create_calls[0]["connect_timeout"] == 5
    assert create_calls[0]["init_command"] == "SET SESSION TRANSACTION READ ONLY"

    await owned_lookup.aclose()
    assert created_pools[0].closed is True
    assert created_pools[0].wait_closed_called is True
    # Drugie wywołanie aclose() jest bezpieczne (idempotentne).
    await owned_lookup.aclose()

    # Po zamknięciu kolejne zapytania rzucają RuntimeError zamiast reaktywować pulę.
    with pytest.raises(RuntimeError, match="zamknięty"):
        await owned_lookup.find_component("LM7805")
    with pytest.raises(RuntimeError, match="zamknięty"):
        await owned_lookup.find_device("TP-Link", "TL-WR740N")
    assert len(create_calls) == 1


@pytest.mark.skipif(
    not os.getenv("TEST_MARIADB_URL"),
    reason="Brak zmiennej TEST_MARIADB_URL",
)
async def test_integration_mariadb_catalog_lookup() -> None:
    url = os.environ["TEST_MARIADB_URL"]
    conn_params = parse_mariadb_url(url)
    admin_pool = await aiomysql.create_pool(minsize=1, maxsize=2, autocommit=True, **conn_params)
    lookup = MariaDBCatalogLookup.from_url(url)

    drop_tables_sql = (
        "DROP TABLE IF EXISTS device_components, device_trade_names, "
        "devices, components, users"
    )

    try:
        async with admin_pool.acquire() as conn:
            async with conn.cursor() as cur:
                await cur.execute(drop_tables_sql)
                ddl_statements = [
                    stmt.strip()
                    for stmt in SCHEMA_PATH.read_text(encoding="utf-8").split(";")
                    if stmt.strip()
                ]
                for stmt in ddl_statements:
                    await cur.execute(stmt)

                await cur.execute(
                    "INSERT INTO users (id, username, email, password_hash) "
                    "VALUES (1, 'tester', 'tester@example.com', 'hash')"
                )

                # Komponenty:
                # 1: miękko usunięty, choć zweryfikowany i z dużą liczbą głosów
                # 2: aktywny, niezweryfikowany, dużo głosów
                # 3: aktywny, zweryfikowany, mniej głosów -> wygrywa dla ST / ogólnego zapytania
                # 4: aktywny, zweryfikowany, producent TI -> wygrywa przy dopasowaniu TI
                # 5: aktywny komponent używany w urządzeniu
                # 6: miękko usunięty komponent powiązany z urządzeniem
                await cur.execute(
                    "INSERT INTO components "
                    "(id, part_number, name, manufacturer, category, manufacturer_doc_url, "
                    "alldatasheet_url, vote_count, is_verified, created_by, deleted_at) VALUES "
                    "(1, 'LM7805', 'Usunięty', 'ST', 'układ scalony', NULL, NULL, 999, TRUE, 1, NOW()), "
                    "(2, 'LM7805', 'Niezweryfikowany', 'ST', 'układ scalony', NULL, NULL, 50, FALSE, 1, NULL), "
                    "(3, 'LM7805', 'Stabilizator 5V ST', 'ST', 'układ scalony', 'https://st.example/7805.pdf', NULL, 5, TRUE, 1, NULL), "
                    "(4, 'LM7805', 'Stabilizator 5V TI', 'Texas Instruments', 'układ scalony', NULL, 'https://all.example/7805', 2, TRUE, 1, NULL), "
                    "(5, 'AR9331', 'SoC Wi-Fi', 'Qualcomm Atheros', 'układ scalony', NULL, NULL, 10, TRUE, 1, NULL), "
                    "(6, 'OLD-CHIP', 'Usunięty układ', 'Unknown', 'układ scalony', NULL, NULL, 1, TRUE, 1, NOW())"
                )

                # Urządzenia:
                # 10: miękko usunięte
                # 11: aktywne niezweryfikowane
                # 12: aktywne zweryfikowane
                await cur.execute(
                    "INSERT INTO devices "
                    "(id, manufacturer, model, category, manufacturer_doc_url, "
                    "vote_count, is_verified, created_by, deleted_at) VALUES "
                    "(10, 'TP-Link', 'TL-WR740N-DEL', 'router', NULL, 100, TRUE, 1, NOW()), "
                    "(11, 'VendorX', 'Box-1', 'inne', NULL, 20, FALSE, 1, NULL), "
                    "(12, 'TP-Link', 'TL-WR740N', 'router', 'https://tplink.example/wr740n.pdf', 7, TRUE, 1, NULL)"
                )

                # Nazwy handlowe: aktywna i miękko usunięta
                await cur.execute(
                    "INSERT INTO device_trade_names (id, device_id, trade_name, deleted_at) VALUES "
                    "(1, 10, 'DELETED-TRADE', NULL), "
                    "(2, 12, 'SOFT-DELETED-TN', NOW()), "
                    "(3, 12, 'WR740N', NULL), "
                    "(4, 11, 'VendorX Box One', NULL)"
                )

                # Komponenty urządzeń:
                # - (12, 5): aktywny
                # - (12, 3): miękko usunięty wpis w device_components
                # - (12, 6): aktywny wpis, ale component id=6 ma deleted_at IS NOT NULL
                await cur.execute(
                    "INSERT INTO device_components (device_id, component_id, quantity, deleted_at) VALUES "
                    "(12, 5, 1, NULL), "
                    "(12, 3, 2, NOW()), "
                    "(12, 6, 1, NULL)"
                )

        # Weryfikacja find_component
        comp_ti = await lookup.find_component(" lm7805 ", " Texas Instruments ")
        assert comp_ti is not None
        assert comp_ti.id == 4
        assert comp_ti.is_verified is True

        comp_fallback = await lookup.find_component("LM7805", "OnSemi")
        assert comp_fallback is not None
        assert comp_fallback.id == 3

        comp_general = await lookup.find_component("LM7805")
        assert comp_general is not None
        assert comp_general.id == 3

        # Weryfikacja find_device (bezpośrednie i trade_names + filtrowanie deleted_at)
        assert await lookup.find_device("TP-Link", "TL-WR740N-DEL") is None
        assert await lookup.find_device(None, "DELETED-TRADE") is None
        assert await lookup.find_device(None, "SOFT-DELETED-TN") is None

        direct_dev = await lookup.find_device("TP-Link", "TL-WR740N")
        assert direct_dev is not None
        assert direct_dev.id == 12
        assert direct_dev.is_verified is True
        assert [c.component_id for c in direct_dev.known_components] == [5]

        tn_dev = await lookup.find_device(None, "WR740N")
        assert tn_dev is not None
        assert tn_dev.id == 12
        assert [c.component_id for c in tn_dev.known_components] == [5]

        tn_combined = await lookup.find_device("VendorX", "Box One")
        assert tn_combined is not None
        assert tn_combined.id == 11
    finally:
        await lookup.aclose()
        async with admin_pool.acquire() as conn:
            async with conn.cursor() as cur:
                await cur.execute(drop_tables_sql)
        admin_pool.close()
        await admin_pool.wait_closed()
