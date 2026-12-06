"""Testy jednostkowe i integracyjne dla `MariaDBKnowledgeLookup`."""

import asyncio
import inspect
import os
from pathlib import Path
from typing import Any

import aiomysql
import pytest

from app.modules.assistant.knowledge import (
    AssistantKnowledgeLookup,
    InventoryKnowledgeLookup,
)
from app.modules.assistant.mariadb_knowledge import MariaDBKnowledgeLookup
from app.modules.identification.mariadb_catalog import parse_mariadb_url

SCHEMA_PATH = Path(__file__).parent / "fixtures" / "schema_assistant_subset.sql"
_TEST_DB_URL = os.environ.get("TEST_DATABASE_URL") or os.environ.get("TEST_MARIADB_URL")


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


def _assert_read_only_sql(executed: list[tuple[str, tuple[Any, ...]]]) -> None:
    for sql, _ in executed:
        stripped = sql.strip().upper()
        assert stripped.startswith("SELECT ")
        for forbidden in ("INSERT ", "UPDATE ", "DELETE ", "DROP ", "ALTER ", "TRUNCATE "):
            assert forbidden not in stripped
        assert "is_verified" not in sql
        assert "vote_count" not in sql


def test_init_requires_pool_or_dsn() -> None:
    with pytest.raises(ValueError):
        MariaDBKnowledgeLookup()


def test_satisfies_assistant_and_inventory_protocols() -> None:
    pool = _FakePool([])
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]
    assert isinstance(lookup, InventoryKnowledgeLookup)

    for proto in (AssistantKnowledgeLookup, InventoryKnowledgeLookup):
        for method_name in (
            "get_component",
            "get_device",
            "search_components",
            "search_devices",
            "find_instructions",
            "resolve_user_id",
            "get_user_inventory_summary",
        ):
            if hasattr(proto, method_name):
                impl = getattr(lookup, method_name)
                assert callable(impl)
                assert inspect.iscoroutinefunction(impl)
                proto_params = list(inspect.signature(getattr(proto, method_name)).parameters)[1:]
                impl_params = list(inspect.signature(impl).parameters)
                assert impl_params == proto_params


async def test_aclose_respects_pool_ownership_and_lazy_init_lock(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    injected_pool = _FakePool([])
    injected_lookup = MariaDBKnowledgeLookup(pool=injected_pool)  # type: ignore[arg-type]
    await injected_lookup.aclose()
    assert injected_pool.closed is False
    assert injected_pool.wait_closed_called is False

    created_pools: list[_FakePool] = []
    create_calls: list[dict[str, Any]] = []

    async def fake_create_pool(**kwargs: Any) -> _FakePool:
        create_calls.append(kwargs)
        await asyncio.sleep(0.01)
        fake_pool = _FakePool([None, None])
        created_pools.append(fake_pool)
        return fake_pool

    monkeypatch.setattr(aiomysql, "create_pool", fake_create_pool)

    owned_lookup = MariaDBKnowledgeLookup.from_url(
        "mariadb://u:p@db.local:3308/elektro", minsize=2, maxsize=6
    )
    res_a, res_b = await asyncio.gather(
        owned_lookup.get_component(1),
        owned_lookup.get_component(2),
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
    assert create_calls[0]["init_command"] == "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci"

    await owned_lookup.aclose()
    assert created_pools[0].closed is True
    assert created_pools[0].wait_closed_called is True
    await owned_lookup.aclose()

    with pytest.raises(RuntimeError, match="zamknięta"):
        await owned_lookup.get_component(1)
    with pytest.raises(RuntimeError, match="zamknięta"):
        await owned_lookup.resolve_user_id("jan")
    assert len(create_calls) == 1


async def test_get_component_hit_and_miss() -> None:
    pool = _FakePool(
        responses=[
            {
                "id": 1,
                "part_number": "NE555",
                "name": "Timer",
                "manufacturer": "TI",
                "category": "układ scalony",
                "description": "Klasyczny timer",
                "manufacturer_doc_url": "https://ti.example/ne555.pdf",
                "alldatasheet_url": None,
                "trust_points": 55,
            },
            None,
        ]
    )
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    comp = await lookup.get_component(1)
    assert comp is not None
    assert comp.id == 1
    assert comp.part_number == "NE555"
    assert comp.trust_points == 55
    assert await lookup.get_component(999) is None

    assert pool.cursor_classes == [aiomysql.DictCursor, aiomysql.DictCursor]
    _assert_read_only_sql(pool.executed)
    sql, params = pool.executed[0]
    assert "deleted_at IS NULL" in sql
    assert "trust_points" in sql
    assert params == (1,)


async def test_get_device_loads_trade_names_and_components() -> None:
    pool = _FakePool(
        responses=[
            {
                "id": 10,
                "manufacturer": "Technics",
                "model": "SU-V500",
                "category": "wzmacniacz",
                "description": "Wzmacniacz stereo",
                "manufacturer_doc_url": None,
                "trust_points": 40,
            },
            [{"device_id": 10, "trade_name": "SU-V500K"}],
            [
                {
                    "device_id": 10,
                    "quantity": 2,
                    "id": 3,
                    "part_number": "NE5532",
                    "name": "Wzmacniacz operacyjny",
                    "manufacturer": "TI",
                    "category": "op-amp",
                    "description": None,
                    "manufacturer_doc_url": None,
                    "alldatasheet_url": None,
                    "trust_points": 30,
                }
            ],
            None,
        ]
    )
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    device = await lookup.get_device(10)
    assert device is not None
    assert device.id == 10
    assert device.trust_points == 40
    assert device.trade_names == ["SU-V500K"]
    assert len(device.components) == 1
    assert device.components[0].quantity == 2
    assert device.components[0].component.part_number == "NE5532"

    assert await lookup.get_device(999) is None

    _assert_read_only_sql(pool.executed)
    assert "deleted_at IS NULL" in pool.executed[0][0]
    assert "deleted_at IS NULL" in pool.executed[1][0]
    assert "dc.deleted_at IS NULL AND c.deleted_at IS NULL" in pool.executed[2][0]


async def test_search_components_sql_and_empty_guard() -> None:
    pool = _FakePool(
        responses=[
            [
                {
                    "id": 1,
                    "part_number": "NE555",
                    "name": "Timer",
                    "manufacturer": "ST",
                    "category": "IC",
                    "description": None,
                    "manufacturer_doc_url": None,
                    "alldatasheet_url": None,
                    "trust_points": 80,
                }
            ]
        ]
    )
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.search_components(["  ", "---"], limit=5) == []
    assert await lookup.search_components(["NE555"], limit=0) == []
    assert pool.executed == []

    found = await lookup.search_components(["ne-555P"], limit=5)
    assert len(found) == 1
    assert found[0].part_number == "NE555"

    _assert_read_only_sql(pool.executed)
    sql, params = pool.executed[0]
    assert "REGEXP_REPLACE(LOWER(part_number)" in sql
    assert "REGEXP_REPLACE(LOWER(name)" in sql
    assert "CHAR_LENGTH(" in sql
    assert "deleted_at IS NULL" in sql
    assert "trust_points DESC, id ASC" in sql
    assert params[-1] == 5
    assert "ne555p" in params


async def test_search_devices_sql_and_short_text_guard() -> None:
    pool = _FakePool(
        responses=[
            [
                {
                    "id": 42,
                    "manufacturer": "Korg",
                    "model": "monotron DELAY",
                    "category": "syntezator",
                    "description": None,
                    "manufacturer_doc_url": None,
                    "trust_points": 25,
                    "match_len": 13,
                }
            ],
            [{"device_id": 42, "trade_name": "Korg monotron DELAY"}],
            [],
        ]
    )
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.search_devices([], limit=3, text="Go!") == []
    assert await lookup.search_devices(["suv500"], limit=0) == []
    assert pool.executed == []

    devices = await lookup.search_devices([], limit=3, text="Mam monotron DELAY")
    assert len(devices) == 1
    assert devices[0].id == 42
    assert devices[0].trade_names == ["Korg monotron DELAY"]

    _assert_read_only_sql(pool.executed)
    sql, params = pool.executed[0]
    assert "REGEXP_REPLACE(LOWER(d.model)" in sql
    assert "REGEXP_REPLACE(LOWER(CONCAT(d.manufacturer, d.model))" in sql
    assert "d.deleted_at IS NULL" in sql
    assert "tn.deleted_at IS NULL" in sql
    assert "ORDER BY match_len DESC, hit_tier ASC, d.trust_points DESC, d.id ASC" in sql
    assert "mammonotrondelay" in params
    assert params[-1] == 3


async def test_find_instructions_loads_component_ids() -> None:
    pool = _FakePool(
        responses=[
            [{"id": 100, "title": "Migacz LED", "content": "Krok 1"}],
            [
                {"instruction_id": 100, "component_id": 1},
                {"instruction_id": 100, "component_id": 2},
            ],
        ]
    )
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.find_instructions([], limit=5) == []
    assert await lookup.find_instructions([1], limit=0) == []
    assert pool.executed == []

    instructions = await lookup.find_instructions([1, 1], limit=3)
    assert len(instructions) == 1
    assert instructions[0].id == 100
    assert instructions[0].component_ids == [1, 2]

    _assert_read_only_sql(pool.executed)
    assert "i.deleted_at IS NULL" in pool.executed[0][0]
    assert "ic.deleted_at IS NULL" in pool.executed[0][0]
    assert "c.deleted_at IS NULL" in pool.executed[0][0]
    # ID komponentów w warunku WHERE i w sortowaniu (CASE), bez rdzeni.
    assert pool.executed[0][1] == (1, 1, 3)


async def test_search_components_by_stems_and_categories_sql() -> None:
    pool = _FakePool(responses=[[]])
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.search_components([], limit=5) == []
    assert pool.executed == []

    await lookup.search_components(
        ["NE555"], limit=4, stems=["silnik", "krokow"], categories=["silnik"]
    )
    _assert_read_only_sql(pool.executed)
    sql, params = pool.executed[0]
    assert "deleted_at IS NULL" in sql
    assert "INSTR(LOWER(COALESCE(category, '')), %s) > 0" in sql
    assert "INSTR(LOWER(COALESCE(description, '')), %s) > 0" in sql
    assert "LOWER(COALESCE(category, '')) IN (%s)" in sql
    # Numer części nadal pierwszy: dokładne trafienie ma warstwę 0, słowa ogólne 3 i 4.
    assert "THEN 0" in sql and "THEN 3 ELSE 4 END" in sql
    # Wartości tylko jako parametry, nigdy w treści SQL.
    assert "krokow" not in sql and "silnik" not in sql
    assert "krokow" in params and "silnik" in params and "ne555" in params
    assert params[-1] == 4
    assert sql.count("%s") == len(params)


async def test_search_devices_and_instructions_by_stems_sql() -> None:
    pool = _FakePool(responses=[[], []])
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.search_devices([], limit=3, stems=["drukark"]) == []
    sql, params = pool.executed[0]
    assert "INSTR(LOWER(COALESCE(d.category, '')), %s) > 0" in sql
    assert "INSTR(LOWER(COALESCE(d.description, '')), %s) > 0" in sql
    assert "INSTR(LOWER(COALESCE(tn.trade_name, '')), %s) > 0" in sql
    assert "d.deleted_at IS NULL" in sql and "tn.deleted_at IS NULL" in sql
    assert "drukark" not in sql and "drukark" in params
    assert sql.count("%s") == len(params)

    assert await lookup.find_instructions([], limit=2, stems=["led"]) == []
    sql, params = pool.executed[1]
    assert "i.deleted_at IS NULL" in sql
    assert "INSTR(LOWER(COALESCE(i.title, '')), %s) > 0" in sql
    assert "INSTR(LOWER(COALESCE(i.content, '')), %s) > 0" in sql
    assert params == ("led", "led", "led", 2)
    assert sql.count("%s") == len(params)
    _assert_read_only_sql(pool.executed)


async def test_resolve_user_id() -> None:
    pool = _FakePool(responses=[{"id": 7}, None])
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.resolve_user_id("   ") is None
    assert pool.executed == []

    assert await lookup.resolve_user_id("  jan_kowalski ") == 7
    assert await lookup.resolve_user_id("brak") is None

    _assert_read_only_sql(pool.executed)
    assert pool.executed[0] == ("SELECT id FROM users WHERE username = %s LIMIT 1", ("jan_kowalski",))


async def test_get_user_inventory_summary_missing_and_empty_user() -> None:
    pool = _FakePool(responses=[None, {"id": 5}, []])
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    assert await lookup.get_user_inventory_summary(0) is None
    assert await lookup.get_user_inventory_summary(999) is None

    empty_summary = await lookup.get_user_inventory_summary(5)
    assert empty_summary is not None
    assert empty_summary.user_id == 5
    assert empty_summary.items == []
    assert empty_summary.buildable_100 == []
    assert empty_summary.almost_buildable == []

    _assert_read_only_sql(pool.executed)


async def test_get_user_inventory_summary_computes_projects_and_is_public_sql() -> None:
    pool = _FakePool(
        responses=[
            {"id": 1},
            [
                {
                    "component_id": 10,
                    "part_number": "NE555",
                    "name": "Timer",
                    "quantity": 1,
                    "from_device": None,
                },
                {
                    "component_id": 20,
                    "part_number": "LM386",
                    "name": "Wzmacniacz",
                    "quantity": 2,
                    "from_device": "Korg monotron",
                },
            ],
            [
                # Instrukcja 100: wymaga 1x NE555 -> 100% buildable
                {
                    "instruction_id": 100,
                    "title": "Migacz",
                    "content": "Opis 100",
                    "component_id": 10,
                    "required_qty": 1,
                    "part_number": "NE555",
                    "name": "Timer",
                },
                # Instrukcja 101: wymaga 2x LM386 i 3x LED -> almost buildable (1 brak)
                {
                    "instruction_id": 101,
                    "title": "Audio amp",
                    "content": "Opis 101",
                    "component_id": 20,
                    "required_qty": 2,
                    "part_number": "LM386",
                    "name": "Wzmacniacz",
                },
                {
                    "instruction_id": 101,
                    "title": "Audio amp",
                    "content": "Opis 101",
                    "component_id": 30,
                    "required_qty": 3,
                    "part_number": "LED-5MM",
                    "name": "Dioda LED",
                },
                # Instrukcja 102: wymaga 1x tylko brakującego komponentu 30 -> 0 posiadanych -> pominięta
                {
                    "instruction_id": 102,
                    "title": "Latarka",
                    "content": "Opis 102",
                    "component_id": 30,
                    "required_qty": 1,
                    "part_number": "LED-5MM",
                    "name": "Dioda LED",
                },
            ],
            [{"component_id": 30, "holders_count": 2}],
            [{"component_id": 30, "listings_count": 4}],
        ]
    )
    lookup = MariaDBKnowledgeLookup(pool=pool)  # type: ignore[arg-type]

    summary = await lookup.get_user_inventory_summary(1, limit=5)
    assert summary is not None
    assert summary.user_id == 1
    assert len(summary.items) == 2
    assert summary.items[0].part_number == "NE555"
    assert summary.items[0].from_device is None
    assert summary.items[1].part_number == "LM386"
    assert summary.items[1].quantity == 2
    assert summary.items[1].from_device == "Korg monotron"

    assert [p.instruction_id for p in summary.buildable_100] == [100]
    assert [p.instruction_id for p in summary.almost_buildable] == [101]
    missing = summary.almost_buildable[0].missing_components
    assert len(missing) == 1
    assert missing[0].component_id == 30
    assert missing[0].required_qty == 3
    assert missing[0].owned_qty == 0
    assert missing[0].missing_qty == 3
    assert missing[0].public_holders_count == 2
    assert missing[0].active_listings_count == 4

    _assert_read_only_sql(pool.executed)
    inv_sql = pool.executed[1][0]
    assert "ii.user_id = %s" in inv_sql
    assert "is_public" not in inv_sql
    holders_sql, holders_params = pool.executed[3]
    assert "ii.is_public = TRUE AND ii.user_id <> %s" in holders_sql
    assert holders_sql.count("ii.is_public = TRUE") == 2
    assert holders_params == (1, 30, 1, 30)
    listings_sql, listings_params = pool.executed[4]
    assert "l.is_active = TRUE AND l.sold_at IS NULL" in listings_sql
    assert "l.type IN ('give', 'sell', 'trade')" in listings_sql
    assert "l.user_id <> %s" in listings_sql
    assert listings_params == (1, 30, 1, 30)


@pytest.mark.skipif(
    not _TEST_DB_URL,
    reason="Brak zmiennej TEST_DATABASE_URL",
)
async def test_integration_mariadb_knowledge_lookup() -> None:
    assert _TEST_DB_URL is not None
    conn_params = parse_mariadb_url(_TEST_DB_URL)
    admin_pool = await aiomysql.create_pool(minsize=1, maxsize=2, autocommit=True, **conn_params)
    lookup = MariaDBKnowledgeLookup.from_url(_TEST_DB_URL)

    drop_tables_sql = (
        "DROP TABLE IF EXISTS listings, inventory_items, instruction_components, "
        "instructions, device_components, device_trade_names, devices, components, users"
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
                    "INSERT INTO users (id, username, email, password_hash) VALUES "
                    "(1, 'jan', 'jan@example.com', 'h1'), "
                    "(2, 'ala', 'ala@example.com', 'h2'), "
                    "(3, 'ola', 'ola@example.com', 'h3')"
                )

                await cur.execute(
                    "INSERT INTO components "
                    "(id, part_number, name, manufacturer, trust_points, created_by, deleted_at) VALUES "
                    "(1, 'NE555', 'Timer 555', 'TI', 90, 1, NULL), "
                    "(2, 'LM386', 'Wzmacniacz audio', 'TI', 70, 1, NULL), "
                    "(3, 'LED-5MM', 'Dioda LED 5mm', 'Generic', 50, 1, NULL), "
                    "(4, '555', 'Krótki układ', 'X', 10, 1, NULL), "
                    "(5, 'OLD-CHIP', 'Usunięty', 'X', 999, 1, NOW())"
                )

                await cur.execute(
                    "INSERT INTO devices "
                    "(id, manufacturer, model, category, trust_points, created_by, deleted_at) VALUES "
                    "(10, 'Korg', 'monotron', 'syntezator', 40, 1, NULL), "
                    "(11, 'Korg', 'monotron DELAY', 'syntezator', 30, 1, NULL), "
                    "(12, 'PINE64', 'PineTime', 'zegarek', 50, 1, NULL), "
                    "(13, 'Old', 'DeletedBox', 'inne', 999, 1, NOW())"
                )

                await cur.execute(
                    "INSERT INTO device_trade_names (id, device_id, trade_name, deleted_at) VALUES "
                    "(1, 12, 'PineTime DevKit', NULL), "
                    "(2, 12, 'DeletedAlias', NOW())"
                )

                await cur.execute(
                    "INSERT INTO device_components (device_id, component_id, quantity, deleted_at) VALUES "
                    "(10, 2, 1, NULL), "
                    "(10, 5, 1, NULL), "
                    "(11, 2, 1, NULL), "
                    "(11, 3, 2, NULL)"
                )

                await cur.execute(
                    "INSERT INTO instructions (id, title, content, author_id, deleted_at) VALUES "
                    "(100, 'Migacz 555', 'Podłącz NE555', 1, NULL), "
                    "(101, 'Wzmacniacz z LED', 'LM386 + 2x LED', 1, NULL), "
                    "(102, 'Usunięta instrukcja', 'Brak', 1, NOW())"
                )

                await cur.execute(
                    "INSERT INTO instruction_components (instruction_id, component_id, quantity, deleted_at) VALUES "
                    "(100, 1, 1, NULL), "
                    "(101, 2, 1, NULL), "
                    "(101, 3, 2, NULL), "
                    "(102, 1, 1, NULL)"
                )

                # Jan ma prywatny NE555 (is_public=FALSE) i 1x Korg monotron (daje 1x LM386).
                # Ala ma 1x LED publicznie, Ola ma 1x LED prywatnie i 1x monotron DELAY publicznie.
                await cur.execute(
                    "INSERT INTO inventory_items (user_id, component_id, device_id, quantity, is_public) VALUES "
                    "(1, 1, NULL, 1, FALSE), "
                    "(1, NULL, 10, 1, FALSE), "
                    "(2, 3, NULL, 1, TRUE), "
                    "(3, 3, NULL, 1, FALSE), "
                    "(3, NULL, 11, 1, TRUE)"
                )

                # Ogłoszenia: Ala sprzedaje LED (active), Ola szuka LED (seek -> ignorowane),
                # Ola oddaje monotron DELAY z LED (give -> liczy się!), Jan ma własne ogłoszenie (ignorowane).
                await cur.execute(
                    "INSERT INTO listings (user_id, type, title, component_id, device_id, is_active, sold_at) VALUES "
                    "(2, 'sell', 'LEDy', 3, NULL, TRUE, NULL), "
                    "(3, 'seek', 'Szukam LED', 3, NULL, TRUE, NULL), "
                    "(3, 'give', 'Oddam monotron DELAY', NULL, 11, TRUE, NULL), "
                    "(2, 'sell', 'Sprzedane LEDy', 3, NULL, TRUE, NOW()), "
                    "(1, 'give', 'Moje LEDy', 3, NULL, TRUE, NULL)"
                )

        assert await lookup.get_component(5) is None
        assert await lookup.get_device(13) is None

        comps = await lookup.search_components(["ne-555P"], limit=5)
        assert [c.part_number for c in comps] == ["NE555"]

        devs = await lookup.search_devices([], limit=5, text="Mam monotron DELAY oraz PineTime")
        assert [d.id for d in devs] == [11, 12, 10]
        assert any(d.id == 12 and d.trade_names == ["PineTime DevKit"] for d in devs)

        instrs = await lookup.find_instructions([1], limit=5)
        assert [i.id for i in instrs] == [100]

        # Słowa ogólne (rdzenie): kategoria/nazwa/tytuł, bez usuniętych rekordów.
        by_stem = await lookup.search_components(["NE555"], limit=5, stems=["diod"])
        assert [c.part_number for c in by_stem] == ["NE555", "LED-5MM"]
        devs_by_stem = await lookup.search_devices([], limit=5, stems=["syntezator"])
        assert [d.id for d in devs_by_stem] == [10, 11]
        instrs_by_stem = await lookup.find_instructions([1], limit=5, stems=["led"])
        assert [i.id for i in instrs_by_stem] == [100, 101]

        assert await lookup.resolve_user_id(" JAN ") == 1
        assert await lookup.resolve_user_id("nie_ma") is None

        summary = await lookup.get_user_inventory_summary(1, limit=8)
        assert summary is not None
        assert [p.instruction_id for p in summary.buildable_100] == [100]
        assert [p.instruction_id for p in summary.almost_buildable] == [101]
        missing_led = summary.almost_buildable[0].missing_components[0]
        assert missing_led.component_id == 3
        assert missing_led.required_qty == 2
        assert missing_led.owned_qty == 0
        assert missing_led.missing_qty == 2
        # Public holders dla LED-5MM (id=3): Ala (luzem public) + Ola (monotron DELAY public; prywatny luzem ignorowany) = 2
        assert missing_led.public_holders_count == 2
        # Aktywne ogłoszenia innych (give/sell/trade, sold_at IS NULL): Ala (sell) + Ola (give monotron DELAY) = 2
        assert missing_led.active_listings_count == 2
    finally:
        await lookup.aclose()
        async with admin_pool.acquire() as conn:
            async with conn.cursor() as cur:
                await cur.execute(drop_tables_sql)
        admin_pool.close()
        await admin_pool.wait_closed()
