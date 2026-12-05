"""Testy implementacji w pamięci AssistantKnowledgeLookup."""

from app.modules.assistant.knowledge import (
    BuildableProjectInfo,
    ComponentInfo,
    DeviceInfo,
    InMemoryKnowledgeLookup,
    InstructionInfo,
    InventoryKnowledgeLookup,
    MissingComponentInfo,
    UserInventoryItemInfo,
    UserInventorySummary,
    normalize_term,
)

NE555 = ComponentInfo(id=1, part_number="NE555", name="Timer", category="układ scalony")
LM7805 = ComponentInfo(id=2, part_number="LM7805", name="Stabilizator 5V")
AMP = DeviceInfo(id=10, manufacturer="Technics", model="SU-V500", trade_names=["SU-V500K"])
BLINKER = InstructionInfo(id=100, title="Migacz LED", content="...", component_ids=[1])


def _kb() -> InMemoryKnowledgeLookup:
    return InMemoryKnowledgeLookup(
        components=[NE555, LM7805], devices=[AMP], instructions=[BLINKER]
    )


def test_normalize_term() -> None:
    assert normalize_term(" SU-V 500/k ") == "suv500k"


async def test_get_by_id() -> None:
    kb = _kb()
    assert await kb.get_component(1) == NE555
    assert await kb.get_component(999) is None
    assert await kb.get_device(10) == AMP


async def test_search_components_ignores_case_and_separators() -> None:
    kb = _kb()
    assert await kb.search_components(["ne-555"], limit=5) == [NE555]
    assert await kb.search_components(["xyz123"], limit=5) == []


async def test_search_components_matches_part_number_prefix() -> None:
    short = ComponentInfo(id=3, part_number="555", name="Krótki")
    kb = InMemoryKnowledgeLookup(components=[NE555, short])
    assert await kb.search_components(["NE555P"], limit=5) == [NE555]
    assert await kb.search_components(["555P"], limit=5) == []


async def test_search_devices_matches_model_and_trade_name() -> None:
    kb = _kb()
    assert await kb.search_devices(["suv500"], limit=5) == [AMP]
    assert await kb.search_devices(["SU-V500K"], limit=5) == [AMP]


async def test_search_respects_limit() -> None:
    kb = _kb()
    assert len(await kb.search_components(["ne555", "lm7805"], limit=1)) == 1


async def test_find_instructions_by_component() -> None:
    kb = _kb()
    assert await kb.find_instructions([1], limit=3) == [BLINKER]
    assert await kb.find_instructions([2], limit=3) == []


# --- Dopasowanie nazw bez cyfr (dane jak w seedzie bazy: PineTime, monotron) -----------

PINETIME = DeviceInfo(id=12, manufacturer="PINE64", model="PineTime")
MONOTRON = DeviceInfo(id=41, manufacturer="Korg", model="monotron")
MONOTRON_DELAY = DeviceInfo(id=42, manufacturer="Korg", model="monotron DELAY")
RPI = DeviceInfo(id=10, manufacturer="Raspberry Pi", model="4 Model B", trade_names=["Raspberry Pi 4"])
CMOY = DeviceInfo(id=7, manufacturer="DIY", model="CMoy")
SHORT = DeviceInfo(id=8, manufacturer="X", model="Go")


def _devices_kb() -> InMemoryKnowledgeLookup:
    return InMemoryKnowledgeLookup(devices=[MONOTRON, PINETIME, MONOTRON_DELAY, RPI, CMOY, SHORT])


async def test_device_name_without_digits_is_found_in_text() -> None:
    kb = _devices_kb()
    assert await kb.search_devices([], limit=3, text="Co odzyskam z PineTime?") == [PINETIME]


async def test_device_found_by_trade_name_in_text() -> None:
    kb = _devices_kb()
    found = await kb.search_devices([], limit=3, text="Rozbieram Raspberry Pi 4, co dalej?")
    assert found == [RPI]


async def test_longer_name_match_goes_first() -> None:
    kb = _devices_kb()
    found = await kb.search_devices([], limit=3, text="Mam monotron DELAY")
    assert found == [MONOTRON_DELAY, MONOTRON]


async def test_short_names_do_not_match_inside_words() -> None:
    kb = _devices_kb()
    assert await kb.search_devices([], limit=3, text="Gotowy projekt na Go?") == []
    assert await kb.search_devices([], limit=3, text="wzmacniacz cmoy") == [CMOY]


# --- InventoryKnowledgeLookup w pamięci --------------------------------------------------


async def test_in_memory_satisfies_inventory_knowledge_lookup_protocol() -> None:
    kb = InMemoryKnowledgeLookup()
    assert isinstance(kb, InventoryKnowledgeLookup)


async def test_in_memory_resolve_user_id_strips_and_casefolds() -> None:
    kb = InMemoryKnowledgeLookup(users={" Jan_Kowalski ": 42, "ania": 7})
    assert await kb.resolve_user_id("jan_kowalski") == 42
    assert await kb.resolve_user_id("  JAN_KOWALSKI ") == 42
    assert await kb.resolve_user_id("Ania") == 7
    assert await kb.resolve_user_id("   ") is None
    assert await kb.resolve_user_id("nieznany") is None


async def test_in_memory_get_user_inventory_summary_and_limit() -> None:
    summary = UserInventorySummary(
        user_id=42,
        items=[
            UserInventoryItemInfo(part_number="NE555", name="Timer", quantity=2),
            UserInventoryItemInfo(
                part_number="LM386", name="Wzmacniacz", quantity=1, from_device="Korg monotron"
            ),
        ],
        buildable_100=[
            BuildableProjectInfo(instruction_id=1, title="Projekt A", content="..."),
            BuildableProjectInfo(instruction_id=2, title="Projekt B", content="..."),
        ],
        almost_buildable=[
            BuildableProjectInfo(
                instruction_id=3,
                title="Projekt C",
                content="...",
                missing_components=[
                    MissingComponentInfo(
                        component_id=9,
                        part_number="LED-5MM",
                        name="Dioda LED",
                        required_qty=2,
                        owned_qty=1,
                        missing_qty=1,
                        public_holders_count=3,
                        active_listings_count=1,
                    )
                ],
            ),
            BuildableProjectInfo(instruction_id=4, title="Projekt D", content="..."),
        ],
    )
    kb = InMemoryKnowledgeLookup(users={"jan": 42}, inventory_by_user={42: summary})

    assert await kb.get_user_inventory_summary(999) is None

    full = await kb.get_user_inventory_summary(42)
    assert full == summary

    limited = await kb.get_user_inventory_summary(42, limit=1)
    assert limited is not None
    assert len(limited.items) == 2
    assert [p.instruction_id for p in limited.buildable_100] == [1]
    assert [p.instruction_id for p in limited.almost_buildable] == [3]

    zero_limit = await kb.get_user_inventory_summary(42, limit=0)
    assert zero_limit is not None
    assert zero_limit.buildable_100 == []
    assert zero_limit.almost_buildable == []
