"""Słownik kategorii (DB.md) i mapowania źródeł na słownik."""

# Wspólny słownik kategorii, zapisany w DB.md. Jedyne dozwolone wartości `category`.
CATEGORIES = frozenset(
    {
        "mikrokontroler",
        "procesor",
        "pamięć",
        "wzmacniacz",
        "zasilanie",
        "interfejs",
        "audio",
        "moduł radiowy",
        "układ scalony",
        "tranzystor",
        "dioda",
        "kondensator",
        "rezystor",
        "cewka",
        "transformator",
        "przekaźnik",
        "czujnik",
        "wyświetlacz",
        "złącze",
        "silnik",
        "moduł",
    }
)

# --- KiCad ------------------------------------------------------------------

# Biblioteki pomijane w całości: symbole ogólne, złącza, grafika, symulacja,
# duplikaty w notacji IEEE oraz rzeczy spoza słownika kategorii.
KICAD_EXCLUDED_LIBRARIES = frozenset(
    {
        "Device",
        "power",
        "Mechanical",
        "Graphic",
        "Jumper",
        "Switch",
        "Simulation_SPICE",
        "Auxiliary_Items",
        "4xxx_IEEE",
        "74xx_IEEE",
        "Fiber_Optic",
        "Valve",
        "Filter",
        "RF_Filter",
    }
)
KICAD_EXCLUDED_PREFIXES = ("Connector",)

# Pierwsze pasujące reguły wygrywają: (dokładna nazwa lub prefiks z "*", kategoria).
_KICAD_CATEGORY_RULES: tuple[tuple[str, str], ...] = (
    ("MCU_Module", "moduł"),
    ("MCU_*", "mikrokontroler"),
    ("CPU*", "procesor"),
    ("DSP_*", "procesor"),
    ("GPU", "procesor"),
    ("Memory_*", "pamięć"),
    ("Amplifier_*", "wzmacniacz"),
    ("Comparator", "wzmacniacz"),
    ("RF_Amplifier", "wzmacniacz"),
    ("Regulator_*", "zasilanie"),
    ("Converter_*", "zasilanie"),
    ("Power_*", "zasilanie"),
    ("Reference_*", "zasilanie"),
    ("Battery_Management", "zasilanie"),
    ("Interface*", "interfejs"),
    ("Isolator", "interfejs"),
    ("Logic_LevelTranslator", "interfejs"),
    ("Audio", "audio"),
    ("RF_Mixer", "układ scalony"),
    ("RF_Switch", "układ scalony"),
    ("RF*", "moduł radiowy"),
    ("Sensor*", "czujnik"),
    # Tyrystory i triaki nie mają osobnej kategorii; najbliżej im do tranzystorów.
    ("Triac_Thyristor", "tranzystor"),
    ("Transistor_*", "tranzystor"),
    ("Diode*", "dioda"),
    ("LED", "dioda"),
    ("Relay*", "przekaźnik"),
    ("Transformer", "transformator"),
    ("Display_*", "wyświetlacz"),
    ("Motor", "silnik"),
)
KICAD_DEFAULT_CATEGORY = "układ scalony"


def _rule_matches(pattern: str, library: str) -> bool:
    if pattern.endswith("*"):
        return library.startswith(pattern[:-1])
    return library == pattern


def kicad_library_excluded(library: str) -> bool:
    return library in KICAD_EXCLUDED_LIBRARIES or library.startswith(KICAD_EXCLUDED_PREFIXES)


def kicad_category(library: str) -> str:
    for pattern, category in _KICAD_CATEGORY_RULES:
        if _rule_matches(pattern, library):
            return category
    return KICAD_DEFAULT_CATEGORY


# --- Wikidata ---------------------------------------------------------------

# Klasy (P31), których instancje importujemy. Ograniczona lista, bo ogólna klasa
# "electronic component" obejmuje w Wikidata m.in. wieże i anteny.
# Kolejność ma znaczenie: klasy szczegółowe przed ogólnymi "układ scalony".
WIKIDATA_ROOT_CLASSES: dict[str, str] = {
    "Q122967152": "procesor",  # CPU model
    "Q5297": "procesor",  # microprocessor
    "Q1466064": "procesor",  # processor
    "Q122901167": "procesor",  # system on a chip model
    "Q610398": "procesor",  # system on a chip
    "Q122760330": "procesor",  # graphics processing unit model
    "Q182656": "procesor",  # chipset
    "Q859595": "procesor",  # coprocessor
    "Q861004": "procesor",  # image processor
    "Q165678": "mikrokontroler",  # microcontroller
    "Q1334973": "mikrokontroler",  # embedded controller
    "Q1418253": "audio",  # sound chip
    "Q217302": "układ scalony",  # application-specific integrated circuit
    "Q115722011": "układ scalony",  # integrated circuit model
    "Q80831": "układ scalony",  # integrated circuit
}

# Bardziej szczegółowe klasy (P31 lub P279) nadpisujące kategorię klasy głównej.
WIKIDATA_SPECIFIC_CLASSES: dict[str, str] = {
    "Q165678": "mikrokontroler",  # microcontroller
    "Q216651": "mikrokontroler",  # Atmel AVR
    "Q851210": "zasilanie",  # voltage regulator
    "Q3092713": "zasilanie",  # linear regulator
    "Q267416": "pamięć",  # static random-access memory
    "Q847207": "pamięć",  # DDR3 SDRAM
    "Q174077": "pamięć",  # flash memory
    "Q205908": "pamięć",  # EEPROM
    "Q1418253": "audio",  # sound chip
    "Q1995838": "audio",  # programmable sound generator
    "Q209121": "czujnik",  # image sensor
    "Q217302": "układ scalony",  # ASIC
}


def wikidata_category(classes: set[str]) -> str | None:
    """Kategoria z zestawu klas elementu (P31 i P279). Szczegółowe klasy mają pierwszeństwo."""
    for qid, category in WIKIDATA_SPECIFIC_CLASSES.items():
        if qid in classes:
            return category
    for qid, category in WIKIDATA_ROOT_CLASSES.items():
        if qid in classes:
            return category
    return None
