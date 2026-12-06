"""Testy Warstwy A: normalizacja, biała lista sufiksów, remisy, BOM i odwrotny BOM."""

import pytest

from app.core.knowledge_index.symbolic import (
    BomEntry,
    SymbolicCatalogIndex,
    base_part_number,
    normalize_symbol,
)


def _index() -> SymbolicCatalogIndex:
    idx = SymbolicCatalogIndex()
    idx.upsert_component(1, "ATmega328P", manufacturer="Microchip")
    idx.upsert_component(2, "LM7805")
    idx.upsert_component(3, "LM7812CT")
    idx.upsert_component(4, "NE555", manufacturer="Texas Instruments")
    idx.upsert_component(5, "LM317T/NOPB")
    idx.upsert_component(6, "RP2040", manufacturer="Raspberry Pi")
    return idx


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("ATmega328P-PU", "atmega328ppu"),
        ("  NE 555 ", "ne555"),
        ("LM317T/NOPB", "lm317tnopb"),
        ("sl_1200.mk2", "sl1200mk2"),
        (None, ""),
    ],
)
def test_normalize_symbol(raw, expected) -> None:
    assert normalize_symbol(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("ATMEGA328P-PU", "atmega328p"),
        ("LM317T/NOPB", "lm317t"),
        ("NE555-N", "ne555"),
        ("LM7805-CT-TR", "lm7805"),
        # Cyfry po separatorze nie są sufiksem obudowy.
        ("LM78-05", "lm7805"),
        ("SL-1200", "sl1200"),
        # Doklejony sufiks zostaje (rozstrzyga go dopiero porównanie z indeksem).
        ("ATmega328PU", "atmega328pu"),
    ],
)
def test_base_part_number_strips_only_whitelisted_delimited_suffixes(raw, expected) -> None:
    assert base_part_number(raw) == expected


def test_exact_match_beats_suffix_match() -> None:
    match = _index().find_component_match("lm 7805")
    assert match is not None
    assert (match.component_id, match.match_type) == (2, "exact")


@pytest.mark.parametrize(
    ("query", "component_id"),
    [
        ("ATMEGA328P-PU", 1),
        ("ATmega328P-AU", 1),
        ("LM7805CT", 2),
        ("LM7805-CT/NOPB", 2),
        ("LM7812", 3),
        ("LM317T", 5),
        ("NE555-N", 4),
    ],
)
def test_package_suffix_matches(query, component_id) -> None:
    match = _index().find_component_match(query)
    assert match is not None
    assert match.component_id == component_id
    assert match.match_type == "package_suffix"


@pytest.mark.parametrize("query", ["LM7809", "LM78", "LM781", "ATmega328", "NE556", "LM7805X12"])
def test_digits_of_the_core_are_never_confused(query) -> None:
    # LM7805 i LM7812 to różne komponenty; brak pewnego dopasowania = None.
    assert _index().find_component_match(query) is None


def test_glued_single_letter_is_not_a_package_suffix() -> None:
    idx = SymbolicCatalogIndex()
    idx.upsert_component(1, "ATmega328")
    # "P" doklejone bez separatora należy do rdzenia (picoPower), więc brak dopasowania.
    assert idx.find_component_match("ATmega328P") is None


def test_tie_breaker_when_trust_points_are_zero() -> None:
    idx = SymbolicCatalogIndex()
    idx.upsert_component(10, "NE555", source="kicad")
    idx.upsert_component(11, "NE555", source="manual")
    idx.upsert_component(12, "NE555", source="kicad")
    idx.upsert_component(13, "NE555", source="kicad")
    idx.upsert_instruction(100)
    idx.set_instruction_components(100, [12])

    match = idx.find_component_match("NE555")
    assert match is not None
    # powiązany z instrukcją > source='manual' > id ASC
    assert match.candidate_ids == (12, 11, 10, 13)

    idx.upsert_component(13, "NE555", source="kicad", trust_points=5)
    assert idx.find_component_match("NE555").component_id == 13


def test_match_prefers_device_bom_and_manufacturer() -> None:
    idx = SymbolicCatalogIndex()
    idx.upsert_component(1, "NE555", manufacturer="ST")
    idx.upsert_component(2, "NE555", manufacturer="Texas Instruments")
    idx.upsert_component(3, "NE555", manufacturer="onsemi")
    idx.upsert_device(50, "Pine64", "PineTime")
    idx.set_device_bom(50, {3: 1})

    # Bez kontekstu wygrywa komponent powiązany z BOM-em (remis przy trust_points = 0).
    assert idx.find_component_match("NE555").component_id == 3
    assert idx.find_component_match("NE555", manufacturer="TI Texas Instruments").component_id == 2
    match = idx.find_component_match("NE555", manufacturer="Texas Instruments", device_id=50)
    assert match.component_id == 3
    assert match.in_device_bom is True
    assert match.is_ambiguous is True


def test_ocr_marking_fallback_tries_lines_and_tokens() -> None:
    idx = _index()
    match = idx.find_component_match(None, ocr_marking="ATMEL\nATMEGA328P\nAU 1423")
    assert match is not None
    assert match.component_id == 1
    assert match.matched_text == "ATMEGA328P"

    # Para tokenów rozdzielonych spacją (NE 555).
    assert idx.find_component_match("", ocr_marking="TI NE 555 P").component_id == 4
    assert idx.find_component_match("XYZ123", ocr_marking="2219 KOREA") is None


def test_symbol_search_for_assistant_orders_exact_first() -> None:
    idx = _index()
    assert idx.find_components_by_symbols(["LM7805CT", "NE555", "XX99"], 5) == [4, 2]
    assert idx.find_components_by_symbols(["NE555"], 0) == []


def _devices() -> SymbolicCatalogIndex:
    idx = SymbolicCatalogIndex()
    for cid, pn in ((1, "RP2040"), (2, "W25Q16"), (3, "AP2112"), (4, "BQ25895"), (5, "NE555")):
        idx.upsert_component(cid, pn)
    idx.upsert_device(10, "Pine64", "PinePhone")
    idx.upsert_device(11, "Pine64", "PinePhone Pro")
    idx.upsert_device(12, "Raspberry Pi", "Pico")
    idx.set_device_trade_names(12, ["RPi Pico", "Raspberry Pi Pico"])
    idx.set_device_bom(10, {4: 1, 3: 2})
    idx.set_device_bom(11, {4: 1, 3: 1, 2: 1})
    idx.set_device_bom(12, {1: 1, 2: 1, 3: 1})
    return idx


def test_find_device_match_variants() -> None:
    idx = _devices()
    m = idx.find_device_match("Pine64", "PinePhone Pro")
    assert (m.device_id, m.match_type) == (11, "manufacturer_model")
    m = idx.find_device_match(None, "pine-phone")
    assert (m.device_id, m.match_type) == (10, "model")
    m = idx.find_device_match(None, "RPi Pico")
    assert (m.device_id, m.match_type) == (12, "trade_name")
    m = idx.find_device_match("Pine64", "PinePhone Pro Explorer Edition")
    assert (m.device_id, m.match_type) == (11, "contained_name")
    # Inny producent: brak dopasowania zamiast zgadywania.
    assert idx.find_device_match("Samsung", "PinePhone") is None
    assert idx.find_device_match("Pine64", None) is None


def test_get_device_bom_and_reverse_bom() -> None:
    idx = _devices()
    assert idx.get_device_bom(10) == [BomEntry(3, 2), BomEntry(4, 1)]
    assert idx.get_device_bom(999) == []

    overlaps = idx.find_devices_by_components([3, 4, 2], min_overlap=2)
    assert [(o.device_id, o.overlap, o.bom_size) for o in overlaps] == [
        (11, 3, 3),
        (10, 2, 2),
        (12, 2, 3),
    ]
    assert idx.find_devices_by_components([1, 5], min_overlap=2) == []
    assert [o.device_id for o in idx.find_devices_by_components([1], min_overlap=1)] == [12]


def test_relations_survive_component_soft_delete_but_are_hidden() -> None:
    idx = _devices()
    idx.remove_component(4)
    assert [e.component_id for e in idx.get_device_bom(10)] == [3]
    assert [o.device_id for o in idx.find_devices_by_components([4, 3], min_overlap=2)] == []
    # Przywrócony komponent wraca do BOM-u bez przeładowania relacji.
    idx.upsert_component(4, "BQ25895")
    assert [e.component_id for e in idx.get_device_bom(10)] == [3, 4]


def test_trade_names_update_replaces_keys_and_device_removal_clears_bom() -> None:
    idx = _devices()
    idx.set_device_trade_names(12, ["Pico W"])
    assert idx.find_device_match(None, "RPi Pico") is not None  # przez "pico" zawarte w nazwie
    assert idx.find_device_match(None, "RPi Pico").match_type == "contained_name"
    assert idx.find_device_match(None, "Pico W").match_type == "trade_name"

    idx.remove_device(12)
    assert idx.find_devices_by_components([1, 2], min_overlap=1) == [
        o for o in idx.find_devices_by_components([2], min_overlap=1)
    ]
    assert idx.devices_containing(1) == []
    assert idx.is_linked("component", 1) is False


def test_devices_in_text_longest_name_first() -> None:
    idx = _devices()
    assert idx.find_devices_in_text("Co odzyskam z PinePhone Pro?", limit=3)[0] == 11
    assert idx.find_devices_in_text("Mam raspberry pi pico", limit=3) == [12]
    assert idx.find_devices_in_text("Mam drukarkę", limit=3) == []


def test_find_device_match_prefix_without_revision() -> None:
    idx = SymbolicCatalogIndex()
    idx.upsert_device(1, "Arduino", "UNO R3")

    matched = idx.find_device_match("Arduino", "Uno")
    assert matched is not None
    assert matched.device_id == 1

    assert idx.find_device_match("Sony", "Uno") is None
