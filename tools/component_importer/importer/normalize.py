"""Czyszczenie i walidacja pól przed zapisem (limity z db/schema.sql)."""

import re
from urllib.parse import urlsplit

from importer.categories import CATEGORIES
from importer.manufacturers import manufacturer_for_url, normalize_manufacturer
from importer.record import ComponentRecord

MAX_PART_NUMBER = 100
MAX_NAME = 255
MAX_MANUFACTURER = 255
MAX_CATEGORY = 100
MAX_URL = 2048
MAX_DESCRIPTION = 2000  # TEXT mieści więcej; dłuższe opisy nic nie wnoszą do paczek

_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")
# Dopuszczalne znaki oznaczenia katalogowego (bez spacji i podkreślników).
_PART_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.+\-/#()]*$")

# Sufiksy obudów i producentów, które KiCad dopisuje do nazwy symbolu po "_".
_PACKAGE_TOKEN_RE = re.compile(
    r"^(TO\d+\w*|SOT\d+[\w-]*|TSOT\d*[\w-]*|SC\d+[\w-]*|SO\d*|SOIC\d*|SOP\d*|SSOP\d*|TSSOP\d*|HTSSOP\d*"
    r"|MSOP\d*|VSSOP\d*|TSOP\d*|DFN\d*|QFN\d*|WSON\d*|VSON\d*|SON\d*|DIP\d*|PDIP\d*|PLCC\d*|QFP\d*|LQFP\d*"
    r"|TQFP\d*|BGA\d*|LGA\d*|WLCSP\d*|DPAK|D2PAK|DDPAK|SMD|THT)$",
    re.IGNORECASE,
)
_MANUFACTURER_SUFFIXES = frozenset({"maxim", "sanyo", "ti", "st", "nxp", "onsemi", "vishay", "rohm"})
# KiCad łączy kilka wariantów w jeden symbol: STM32F031F_4-6_Px = STM32F031F4Px i STM32F031F6Px.
_VARIANT_RE = re.compile(r"^([A-Za-z0-9]+)_([A-Za-z0-9](?:-[A-Za-z0-9])+)_([A-Za-z0-9]+)$")


def clean_text(value: str | None, max_len: int) -> str | None:
    if value is None:
        return None
    cleaned = " ".join(_CONTROL_RE.sub(" ", value).split())
    if not cleaned:
        return None
    if len(cleaned) > max_len:
        cleaned = cleaned[: max_len - 1].rstrip() + "…"
    return cleaned


def clean_url(url: str | None) -> str | None:
    if not url:
        return None
    url = url.strip()
    if url == "~" or len(url) > MAX_URL or _CONTROL_RE.search(url) or " " in url:
        return None
    try:
        parts = urlsplit(url)
    except ValueError:
        return None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    return url


def manufacturer_doc_url(url: str | None) -> str | None:
    """Link tylko wtedy, gdy prowadzi do domeny producenta z białej listy."""
    url = clean_url(url)
    if url is None or manufacturer_for_url(url) is None:
        return None
    return url


def is_valid_part_number(part: str) -> bool:
    return (
        2 <= len(part) <= MAX_PART_NUMBER
        and _PART_RE.match(part) is not None
        and any(ch.isdigit() for ch in part)
    )


def kicad_part_numbers(value: str) -> list[str]:
    """Oznaczenia katalogowe z pola Value symbolu KiCad; pusta lista = symbol ogólny, pomijamy."""
    value = value.strip()
    variant = _VARIANT_RE.match(value)
    if variant:
        prefix, options, suffix = variant.groups()
        candidates = [prefix + option + suffix for option in options.split("-")]
    elif "_" in value:
        base, _, rest = value.partition("_")
        tokens = [t for t in rest.split("_") if t]
        if tokens and all(
            _PACKAGE_TOKEN_RE.match(t) or t.lower() in _MANUFACTURER_SUFFIXES for t in tokens
        ):
            candidates = [base]
        else:
            return []
    else:
        candidates = [value]
    return [c for c in candidates if is_valid_part_number(c)]


# Biblioteki AVR w KiCad mają oznaczenia z literą obudowy (ATmega328P-P, -A, -M, -MM),
# które nie są pełnymi kodami zamówieniowymi (-PU, -AU, -MU). Zostawiamy rdzeń oznaczenia.
_AVR_PACKAGE_SUFFIX_RE = re.compile(r"-[A-Z]{1,3}$")
AVR_LIBRARY_PREFIXES = ("MCU_Microchip_ATmega", "MCU_Microchip_ATtiny", "MCU_Microchip_AVR")


def strip_avr_package_suffix(part: str) -> str:
    return _AVR_PACKAGE_SUFFIX_RE.sub("", part)


def finalize(record: ComponentRecord) -> ComponentRecord | None:
    """Ostateczna walidacja rekordu; None = rekord odrzucony."""
    part = clean_text(record.part_number, MAX_PART_NUMBER)
    if part is None or not is_valid_part_number(part):
        return None
    name = clean_text(record.name, MAX_NAME) or part
    category = record.category if record.category in CATEGORIES else None
    if category is None:
        return None
    return record.with_changes(
        part_number=part,
        name=name,
        manufacturer=clean_text(normalize_manufacturer(record.manufacturer), MAX_MANUFACTURER),
        category=clean_text(category, MAX_CATEGORY),
        description=clean_text(record.description, MAX_DESCRIPTION),
        manufacturer_doc_url=manufacturer_doc_url(record.manufacturer_doc_url),
        source_url=clean_url(record.source_url),
    )


_WORD_RE = re.compile(r"[A-Za-z]{3,}")
# Słowa określające rodzaj części; człon opisu z takim słowem najlepiej nadaje się na nazwę.
_TYPE_WORD_RE = re.compile(
    r"(regulator|converter|amplifier|op-?amp|transceiver|receiver|transmitter|microcontroller|\bMCU\b"
    r"|microprocessor|processor|\bSoC\b|\bFPGA\b|\bCPLD\b|driver|controller|sensor|diode|rectifier|transistor"
    r"|MOSFET|\bIGBT\b|thyristor|triac|memory|EEPROM|\bSRAM\b|\bDRAM\b|\bROM\b|module|timer|buffer|switch"
    r"|reference|\bADC\b|\bDAC\b|comparator|optocoupler|isolator|relay|\bLED\b|display|codec|interface"
    r"|expander|bridge|oscillator|supervisor|charger|gate|counter|multiplexer|decoder|encoder|latch"
    r"|flip-flop|register|inverter|translator|protection|suppressor|transformer|motor|accelerometer"
    r"|gyroscope|magnetometer|clock|synthesizer|mixer|filter|attenuator|PHY|ethernet|USB|UART|CAN\b)",
    re.IGNORECASE,
)
# Człony typu "32 kB SRAM", "2kB Flash": parametr, a nie rodzaj części.
_SIZE_SPEC_RE = re.compile(r"^\d[\d.,]*\s*[kKMG]?i?(B|b|W|bit|Bit|byte|Byte)\b")
MAX_GENERATED_NAME = 120


def _shorten(text: str) -> str:
    if len(text) <= MAX_GENERATED_NAME:
        return text
    return text[: MAX_GENERATED_NAME - 1].rsplit(" ", 1)[0] + "…"


def name_from_description(description: str | None, keywords: str | None = None) -> str | None:
    """Krótka nazwa z opisu KiCad.

    Opisy zaczynają się często od parametrów ("20MHz, 32kB Flash, 2kB SRAM, DIP-28"), więc
    pierwszy człon bywa bezużyteczny. Kolejność: człon opisu ze słowem określającym rodzaj
    części, słowa kluczowe z takim słowem, najdłuższy człon ze słowami.
    """
    clauses = [c.strip() for c in re.split(r"[,;]\s", description or "") if c.strip()]
    typed = [c for c in clauses if _TYPE_WORD_RE.search(c) and not _SIZE_SPEC_RE.match(c)]
    if typed:
        return _shorten(typed[0])
    if keywords and _TYPE_WORD_RE.search(keywords):
        return _shorten(keywords.strip())
    wordy = [c for c in clauses if _WORD_RE.search(c)]
    if not wordy:
        return None
    return _shorten(max(wordy, key=len))
