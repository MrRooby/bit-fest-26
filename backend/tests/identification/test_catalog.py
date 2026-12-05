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
                name="Stabilizator 5V (niezweryfikowany)",
                manufacturer="ST",
                is_verified=False,
                vote_count=20,
            ),
            ComponentMatch(
                id=2,
                part_number="LM7805",
                name="Stabilizator 5V TI",
                manufacturer="Texas Instruments",
                is_verified=True,
                vote_count=3,
            ),
            ComponentMatch(
                id=3,
                part_number="LM7805",
                name="Stabilizator 5V ST (zweryfikowany)",
                manufacturer="ST",
                is_verified=True,
                vote_count=10,
            ),
        ]
    )

    # Gdy producent jest znany i istnieje w bazie — wygrywa jego rekord.
    match_ti = await catalog.find_component(" lm7805 ", " texas instruments ")
    assert match_ti is not None
    assert match_ti.id == 2

    # Gdy producent nie pasuje do żadnego rekordu — fallback po part_number wg (is_verified DESC, vote_count DESC).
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
            is_verified=True,
        )
    ]
    router_dev = DeviceMatch(
        id=42,
        manufacturer="TP-Link",
        model="TL-WR740N",
        category="router",
        is_verified=True,
        vote_count=7,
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
