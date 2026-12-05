import json
from pathlib import Path

import pytest

from importer.categories import kicad_category, kicad_library_excluded, wikidata_category
from importer.sexpr import SExprError, parse
from importer.sources.kicad import library_records, read_library
from importer.sources.wikidata import parse_results

FIXTURES = Path(__file__).parent / "fixtures"


def test_sexpr_parses_strings_and_nesting():
    tree = parse('(lib (symbol "A \\"q\\"" (property "Value" "x y")) (n 1.27))')
    assert tree[0] == "lib"
    assert tree[1] == ["symbol", 'A "q"', ["property", "Value", "x y"]]
    assert tree[2] == ["n", "1.27"]


@pytest.mark.parametrize("text", ["(a (b)", '(a "x)', ")", ""])
def test_sexpr_rejects_broken_input(text):
    with pytest.raises(SExprError):
        parse(text)


def test_kicad_library_records_from_symdir():
    symbols = read_library(FIXTURES / "Timer.kicad_symdir")
    records = {r.part_number: r for r in library_records("Timer", symbols, "10.0.8", "Timer.kicad_symdir")}

    # Q_NPN_EBC to symbol ogólny, pomijany.
    assert set(records) == {"XT555D", "XT555P", "XT7805"}

    parent = records["XT555D"]
    assert parent.name == "Precision Timers"
    assert parent.manufacturer == "Texas Instruments"  # z domeny datasheetu
    assert parent.manufacturer_doc_url == "http://www.ti.com/lit/ds/symlink/xt555.pdf"
    assert parent.category == "układ scalony"
    assert parent.description == "Precision Timers, 555 compatible, SOIC-8. Keywords: single timer 555"
    assert parent.source == "kicad"
    assert parent.source_url == (
        "https://gitlab.com/kicad/libraries/kicad-symbols/-/blob/10.0.8/Timer.kicad_symdir/XT555D.kicad_sym"
    )

    # Symbol pochodny dziedziczy opis i datasheet ("~") po rodzicu.
    derived = records["XT555P"]
    assert derived.description == parent.description
    assert derived.manufacturer_doc_url == parent.manufacturer_doc_url

    # Sufiks obudowy usunięty, link do sklepu odrzucony, producent nieznany.
    regulator = records["XT7805"]
    assert regulator.manufacturer_doc_url is None
    assert regulator.manufacturer is None
    assert regulator.name == "Positive 1A 35V Linear Regulator"


def test_kicad_library_manufacturer_wins_over_datasheet():
    symbols = read_library(FIXTURES / "Timer.kicad_symdir")
    records = list(library_records("MCU_ST_STM32F1", symbols, "t", "x"))
    assert {r.manufacturer for r in records} == {"STMicroelectronics"}
    assert {r.category for r in records} == {"mikrokontroler"}


def test_kicad_excluded_libraries_yield_nothing():
    symbols = read_library(FIXTURES / "Timer.kicad_symdir")
    assert list(library_records("Device", symbols, "t", "x")) == []
    assert kicad_library_excluded("Connector_Generic")
    assert not kicad_library_excluded("Regulator_Linear")


@pytest.mark.parametrize(
    ("library", "category"),
    [
        ("MCU_Module", "moduł"),
        ("MCU_ST_STM32F1", "mikrokontroler"),
        ("Regulator_Linear", "zasilanie"),
        ("RF_Module", "moduł radiowy"),
        ("RF_Amplifier", "wzmacniacz"),
        ("Transistor_FET", "tranzystor"),
        ("74xx", "układ scalony"),
    ],
)
def test_kicad_category(library, category):
    assert kicad_category(library) == category


def test_wikidata_category_prefers_specific_class():
    assert wikidata_category({"Q115722011", "Q122967152"}) == "procesor"
    assert wikidata_category({"Q115722011", "Q3092713"}) == "zasilanie"
    assert wikidata_category({"Q115722011"}) == "układ scalony"
    assert wikidata_category({"Q1"}) is None


def test_wikidata_parse_results():
    data = json.loads((FIXTURES / "wikidata_sample.json").read_text(encoding="utf-8"))
    records = {r.part_number: r for r in parse_results(data)}

    assert set(records) == {"XC8700K", "XM328P", "XR317"}  # "Some Tower": spacja, brak cyfry

    cpu = records["XC8700K"]
    assert cpu.manufacturer == "Intel"
    assert cpu.category == "procesor"
    assert cpu.manufacturer_doc_url == "https://www.intel.com/xc8700k"
    assert cpu.source == "wikidata"
    assert cpu.source_url == "https://www.wikidata.org/wiki/Q1"

    mcu = records["XM328P"]
    assert mcu.manufacturer == "Microchip"
    assert mcu.category == "mikrokontroler"
    assert mcu.name == "XM328P"

    regulator = records["XR317"]
    assert regulator.manufacturer is None
    assert regulator.category == "zasilanie"
    assert regulator.name == "adjustable linear voltage regulator"
