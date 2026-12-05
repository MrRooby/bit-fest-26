import pytest

from importer import normalize
from importer.manufacturers import manufacturer_for_url, normalize_manufacturer
from importer.record import ComponentRecord


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("NE555P", ["NE555P"]),
        ("LM7805_TO220", ["LM7805"]),
        ("LM1117_SOT223", ["LM1117"]),
        ("DG418LEUA_Maxim", ["DG418LEUA"]),
        ("TL431_SOT23_SOT353", ["TL431"]),
        ("STM32F031F_4-6_Px", ["STM32F031F4Px", "STM32F031F6Px"]),
        ("STM32F091C_B-C_Ux", ["STM32F091CBUx", "STM32F091CCUx"]),
        ("STM32F103C8Tx", ["STM32F103C8Tx"]),
        ("ATmega328P-AU", ["ATmega328P-AU"]),
        ("Q_NPN_EBC", []),
        ("Conn_01x02", []),
        ("PIC16F18346-SS_0", []),
        ("LED", []),
        ("Speaker", []),
    ],
)
def test_kicad_part_numbers(value, expected):
    assert normalize.kicad_part_numbers(value) == expected


def test_strip_avr_package_suffix():
    assert normalize.strip_avr_package_suffix("ATmega328P-MM") == "ATmega328P"
    assert normalize.strip_avr_package_suffix("ATtiny85-20PU") == "ATtiny85-20PU"


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("~", None),
        ("", None),
        ("http://www.ti.com/lit/ds/symlink/ne555.pdf", "http://www.ti.com/lit/ds/symlink/ne555.pdf"),
        ("https://ww1.microchip.com/x.pdf", "https://ww1.microchip.com/x.pdf"),
        ("https://www.mouser.com/datasheet/x.pdf", None),
        ("https://www.alldatasheet.com/view.jsp?x", None),
        ("https://lcsc.com/x.pdf", None),
        ("https://github.com/x/y", None),
        ("ftp://ti.com/x.pdf", None),
        ("javascript:alert(1)", None),
        ("https://evil-ti.com/x.pdf", None),
        ("https://ti.com.evil.org/x.pdf", None),
    ],
)
def test_manufacturer_doc_url(url, expected):
    assert normalize.manufacturer_doc_url(url) == expected


def test_manufacturer_for_url_prefers_longest_domain():
    assert manufacturer_for_url("https://www.ti.com.cn/x") == "Texas Instruments"
    assert manufacturer_for_url("https://toshiba.semicon-storage.com/x") == "Toshiba"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Intel Corporation", "Intel"),
        ("Atmel", "Microchip"),
        ("ON Semiconductor", "onsemi"),
        ("Diodes Incorporated", "Diodes Incorporated"),
        ("NXP Semiconductors", "NXP"),
        ("Texas Instruments Inc.", "Texas Instruments"),
        ("Acme", "Acme"),
        ("  ", None),
        (None, None),
    ],
)
def test_normalize_manufacturer(raw, expected):
    assert normalize_manufacturer(raw) == expected


@pytest.mark.parametrize(
    ("description", "keywords", "expected"),
    [
        ("Precision Timers, 555 compatible, PDIP-8", None, "Precision Timers"),
        ("1A, 1.2MHz Synchronous Buck Regulator, SOT-23", None, "1.2MHz Synchronous Buck Regulator"),
        ("20MHz, 32kB Flash, 2kB SRAM, 1kB EEPROM, DIP-28", "AVR 8bit Microcontroller MegaAVR", "AVR 8bit Microcontroller MegaAVR"),
        ("+3.3V, ±15kV ESD-Protected, RS-485/RS-422 Transceivers, SOIC-8", None, "RS-485/RS-422 Transceivers"),
        ("", None, None),
        (None, None, None),
    ],
)
def test_name_from_description(description, keywords, expected):
    assert normalize.name_from_description(description, keywords) == expected


def _record(**overrides):
    base = dict(
        part_number="NE555P",
        name="Precision Timers",
        manufacturer="Texas Instruments",
        category="układ scalony",
        description="Timer",
        manufacturer_doc_url="http://www.ti.com/x.pdf",
        source="kicad",
        source_url="https://gitlab.com/x",
    )
    base.update(overrides)
    return ComponentRecord(**base)


def test_finalize_rejects_category_outside_dictionary():
    assert normalize.finalize(_record(category="lampa")) is None


def test_finalize_rejects_invalid_part_number():
    assert normalize.finalize(_record(part_number="LED")) is None
    assert normalize.finalize(_record(part_number="X" * 101 + "1")) is None


def test_finalize_truncates_and_cleans():
    record = normalize.finalize(
        _record(name="A" * 300, description="line\x00one\n two", manufacturer_doc_url="https://mouser.com/x")
    )
    assert record is not None
    assert len(record.name) == normalize.MAX_NAME
    assert record.description == "line one two"
    assert record.manufacturer_doc_url is None


def test_finalize_falls_back_to_part_number_for_empty_name():
    assert normalize.finalize(_record(name="  ")).name == "NE555P"
