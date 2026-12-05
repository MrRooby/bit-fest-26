"""Testy implementacji w pamięci AssistantKnowledgeLookup."""

from app.modules.assistant.knowledge import (
    ComponentInfo,
    DeviceInfo,
    InMemoryKnowledgeLookup,
    InstructionInfo,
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
