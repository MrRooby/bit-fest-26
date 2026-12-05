"""Testy protokołu CatalogLookup oraz implementacji Null/InMemory."""

from app.modules.identification.catalog import (
    ComponentMatch,
    DeviceMatch,
    InMemoryCatalogLookup,
    KnownDeviceComponent,
    NullCatalogLookup,
)


async def test_null_catalog_lookup_always_returns_none() -> None:
    catalog = NullCatalogLookup()
    assert await catalog.find_component("LM7805", "Texas Instruments") is None
    assert await catalog.find_device("TP-Link", "TL-WR740N") is None


async def test_in_memory_find_component_picks_best_single_record_and_prefers_manufacturer() -> None:
    catalog = InMemoryCatalogLookup(
        components=[
            ComponentMatch(
                id=1,
                part_number="LM7805",
                name="Stabilizator 5V (nowy)",
                manufacturer="ST",
                trust_points=20,
            ),
            ComponentMatch(
                id=2,
                part_number="LM7805",
                name="Stabilizator 5V TI",
                manufacturer="Texas Instruments",
                trust_points=105,
            ),
            ComponentMatch(
                id=3,
                part_number="LM7805",
                name="Stabilizator 5V ST (zweryfikowany)",
                manufacturer="ST",
                trust_points=120,
            ),
        ]
    )

    # Gdy producent nie pasuje do żadnego rekordu — fallback po part_number wg trust_points DESC.
    match_ti = await catalog.find_component(" lm7805 ", " texas instruments ")
    assert match_ti is not None
    assert match_ti.id == 2

    # Gdy producent nie pasuje do żadnego rekordu — fallback po part_number wg trust_points DESC.
    match_fallback = await catalog.find_component("lm7805", "OnSemi")
    assert match_fallback is not None
    assert match_fallback.id == 3

    # Brak part_number lub nieistniejący -> None.
    assert await catalog.find_component("   ") is None
    assert await catalog.find_component("UNKNOWN-999") is None


async def test_in_memory_find_device_matches_direct_and_trade_names() -> None:
    known = [
        KnownDeviceComponent(
            component_id=10,
            part_number="AR9331",
            name="SoC Wi-Fi",
            manufacturer="Qualcomm Atheros",
            category="układ scalony",
            quantity=1,
            trust_points=100,
        )
    ]
    router_dev = DeviceMatch(
        id=42,
        manufacturer="TP-Link",
        model="TL-WR740N",
        category="router",
        trust_points=120,
        known_components=known,
    )
    catalog = InMemoryCatalogLookup(
        devices=[router_dev],
        trade_names={"WR740N": 42, "TP-Link Archer C7": 999},
    )

    direct = await catalog.find_device(" tp-link ", "tl-wr740n")
    assert direct is not None
    assert direct.id == 42
    assert len(direct.known_components) == 1
    assert direct.known_components[0].part_number == "AR9331"

    by_trade_name = await catalog.find_device(None, "wr740n")
    assert by_trade_name is not None
    assert by_trade_name.id == 42

    assert await catalog.find_device("TP-Link", "Archer C7") is None
    assert await catalog.find_device(None, None) is None


async def test_in_memory_matches_package_suffix_whitelist_and_avoids_core_confusion() -> None:
    catalog = InMemoryCatalogLookup(
        components=[
            ComponentMatch(id=1, part_number="ATmega328P", name="MCU AVR"),
            ComponentMatch(id=2, part_number="LM7812", name="Stabilizator 12V"),
            ComponentMatch(id=3, part_number="LM385", name="Źródło napięcia odniesienia"),
        ]
    )

    matched = await catalog.find_component("ATMEGA328P-PU")
    assert matched is not None
    assert matched.id == 1

    # Różna cyfra w rdzeniu nigdy nie daje potwierdzenia (LM7805 != LM7812, LM358 != LM385).
    assert await catalog.find_component("LM7805") is None
    assert await catalog.find_component("LM358") is None

    # Ale LM358 vs LM385 może pojawić się wyłącznie jako kandydat.
    candidates = await catalog.find_component_candidates("LM358")
    assert [c.part_number for c in candidates] == ["LM385"]


async def test_in_memory_fuzzy_device_and_reverse_bom() -> None:
    uno = DeviceMatch(
        id=1,
        manufacturer="Arduino",
        model="UNO R3",
        known_components=[
            KnownDeviceComponent(component_id=10, part_number="ATmega328P", name="MCU"),
            KnownDeviceComponent(component_id=11, part_number="ATmega16U2", name="USB-UART"),
        ],
    )
    rpi = DeviceMatch(
        id=2,
        manufacturer="Raspberry Pi",
        model="4 Model B",
        known_components=[
            KnownDeviceComponent(component_id=20, part_number="BCM2711", name="SoC"),
        ],
    )
    catalog = InMemoryCatalogLookup(devices=[uno, rpi])

    dev_uno = await catalog.find_device("Arduino", "Uno")
    assert dev_uno is not None
    assert dev_uno.id == 1

    dev_rpi = await catalog.find_device("Raspberry Pi Foundation", "Raspberry Pi 4")
    assert dev_rpi is not None
    assert dev_rpi.id == 2

    rev = await catalog.find_devices_by_components([10, 11])
    assert [d.id for d in rev] == [1]
    assert await catalog.find_devices_by_components([10]) == []
