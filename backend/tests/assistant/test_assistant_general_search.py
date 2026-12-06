"""Wyszukiwanie po zwykłych słowach: rdzenie, synonimy kategorii, kontynuacje, zapas."""

import pytest

from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import (
    ComponentInfo,
    DeviceComponentInfo,
    DeviceInfo,
    InMemoryKnowledgeLookup,
    InstructionInfo,
    UserInventoryItemInfo,
    UserInventorySummary,
)
from app.modules.assistant.schemas import AskRequest
from app.modules.assistant.search_terms import (
    category_for_word,
    extract_general_terms,
    question_mentions_inventory,
    stem_word,
)
from app.modules.assistant.service import AssistantService

# --- Rdzenie i ekstrakcja -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("word", "stem"),
    [
        ("drukarki", "drukark"),
        ("krokowego", "krokow"),
        ("silnika", "silnik"),
        ("silników", "silnik"),
        ("zasilaczem", "zasilacz"),
        ("płyty", "płyt"),
        ("głównej", "główn"),
        ("diodami", "diod"),
        ("mikrofalówkę", "mikrofalówk"),
        ("kondensator", "kondensator"),
        ("Arduino", "arduin"),
    ],
)
def test_stem_word_strips_polish_endings(word: str, stem: str) -> None:
    assert stem_word(word) == stem


def test_stem_word_keeps_minimum_stem_length() -> None:
    # "diody" -> "diod" (4 znaki), ale "ledy" zostaje, bo rdzeń "led" byłby za krótki.
    assert stem_word("diody") == "diod"
    assert stem_word("ledy") == "ledy"
    assert stem_word("krok") == "krok"


@pytest.mark.parametrize(
    ("word", "category"),
    [
        ("krokowy", "silnik"),
        ("stepper", "silnik"),
        ("silniczek", "silnik"),
        ("zasilacz", "zasilanie"),
        ("ładowarki", "zasilanie"),
        ("LED", "dioda"),
        ("diody", "dioda"),
        ("elektrolit", "kondensator"),
        ("pamięci", "pamięć"),
        ("wyświetlacza", "wyświetlacz"),
        ("złącza", "złącze"),
        ("radiowy", "moduł radiowy"),
        ("drukarka", None),
        ("radiator", None),
    ],
)
def test_category_for_word(word: str, category: str | None) -> None:
    assert category_for_word(word) == category


@pytest.mark.parametrize(
    ("question", "stems", "categories"),
    [
        ("Co wartościowego wyjmę ze starej drukarki?", ["drukark"], []),
        ("Mam zasilacz ATX, co z niego odzyskam?", ["zasilacz", "atx"], ["zasilanie"]),
        ("Do czego mogę użyć silnika krokowego?", ["silnik", "krokow"], ["silnik"]),
        (
            "Mam Arduino Uno i kilka diod LED, co zbuduję?",
            ["arduin", "diod", "led"],
            ["mikrokontroler", "dioda"],
        ),
        ("Co to jest kondensator 100uF 25V?", ["kondensator"], ["kondensator"]),
        ("Czy z płyty głównej coś się przyda?", ["płyt", "główn"], []),
        # Same stop-słowa, bezokoliczniki i numery części -> brak słów ogólnych.
        ("a jak go bezpiecznie wylutować?", [], []),
        ("Czym zastąpić NE555?", [], []),
        ("Ile kosztuje ESP32 na rynku?", [], []),
    ],
)
def test_extract_general_terms(question: str, stems: list[str], categories: list[str]) -> None:
    terms = extract_general_terms(question)
    assert terms.stems == stems
    assert terms.categories == categories


def test_extract_general_terms_dedupes_and_limits() -> None:
    terms = extract_general_terms("silnik silnika silniki", limit=6)
    assert terms.stems == ["silnik"]
    many = extract_general_terms(
        "drukarka skaner laptop telefon router monitor klawiatura głośnik", limit=3
    )
    assert len(many.stems) == 3
    assert not extract_general_terms("a b co to jest?")


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("Co mogę zbudować?", True),
        ("Mam Arduino Uno, co zbuduję?", True),
        ("Co zrobić z mojego zapasu?", True),
        ("Z tego co mam, co da się złożyć?", True),
        ("Do czego mogę użyć silnika krokowego?", False),
        ("Czym zastąpić NE555?", False),
        ("Ile kosztuje ESP32 na rynku?", False),
    ],
)
def test_question_mentions_inventory(question: str, expected: bool) -> None:
    assert question_mentions_inventory(question) is expected


# --- Katalog testowy (dane demo z scripts/ mają za mało rekordów) ----------------------------

NE555 = ComponentInfo(id=1, part_number="NE555", name="Timer", category="układ scalony", trust_points=120)
LM7805 = ComponentInfo(id=2, part_number="LM7805", name="Stabilizator napięcia 5 V", category="zasilanie")
BC547 = ComponentInfo(id=3, part_number="BC547", name="Tranzystor NPN małej mocy", category="tranzystor")
STEPPER = ComponentInfo(
    id=4,
    part_number="28BYJ-48",
    name="Silnik krokowy 5 V",
    category="silnik",
    description="Unipolarny silnik krokowy z przekładnią, spotykany w drukarkach i klimatyzatorach.",
)
DRIVER = ComponentInfo(
    id=5, part_number="A4988", name="Sterownik silnika krokowego", category="moduł"
)
ESP32 = ComponentInfo(id=6, part_number="ESP32-WROOM-32", name="Moduł Wi-Fi/BT", category="moduł radiowy")
ATMEGA = ComponentInfo(id=7, part_number="ATmega328P", name="Mikrokontroler AVR", category="mikrokontroler")
LED = ComponentInfo(id=8, part_number="LED-5MM", name="Dioda LED 5 mm", category="dioda")
CAP = ComponentInfo(
    id=9,
    part_number="EEU-FR1E101",
    name="Kondensator elektrolityczny 100 uF 25 V",
    category="kondensator",
)
MOSFET = ComponentInfo(
    id=11, part_number="IRF540N", name="MOSFET N", category="tranzystor",
    description="Klucz do sterowania silnikiem DC lub taśmą LED.",
)

PSU = DeviceInfo(
    id=10,
    manufacturer="Przykład",
    model="ATX-450",
    category="zasilacz ATX",
    description="Zasilacz komputerowy ATX 450 W.",
    components=[DeviceComponentInfo(component=LM7805), DeviceComponentInfo(component=BC547)],
)
PRINTER = DeviceInfo(
    id=20,
    manufacturer="HP",
    model="DeskJet 2130",
    category="drukarka",
    description="Drukarka atramentowa z silnikami krokowymi i czujnikiem papieru.",
    components=[DeviceComponentInfo(component=STEPPER, quantity=2)],
)
MICROWAVE = DeviceInfo(
    id=30,
    manufacturer="Samsung",
    model="ME83X",
    category="kuchenka mikrofalowa",
    description="Magnetron, transformator wysokiego napięcia, kondensator HV.",
)
MOTHERBOARD = DeviceInfo(
    id=40,
    manufacturer="Gigabyte",
    model="B450M DS3H",
    category="płyta główna",
    description="Płyta główna AM4 z kondensatorami polimerowymi i układem audio.",
)

BLINKER = InstructionInfo(
    id=100, title="Migacz LED na NE555", content="Układ astabilny na NE555.", component_ids=[1, 3, 8]
)
STEPPER_DRIVE = InstructionInfo(
    id=101,
    title="Sterowanie silnikiem krokowym z Arduino",
    content="ATmega328P i sterownik A4988 obracają silnik 28BYJ-48.",
    component_ids=[4, 5, 7],
)
PLOTTER = InstructionInfo(
    id=102,
    title="Mini ploter z części starej drukarki",
    content="Wykorzystaj dwa silniki krokowe i prowadnice z drukarki.",
    component_ids=[],
)


def _catalog(**kwargs) -> InMemoryKnowledgeLookup:
    return InMemoryKnowledgeLookup(
        components=[NE555, LM7805, BC547, STEPPER, DRIVER, ESP32, ATMEGA, LED, CAP, MOSFET],
        devices=[PSU, PRINTER, MICROWAVE, MOTHERBOARD],
        instructions=[BLINKER, STEPPER_DRIVE, PLOTTER],
        **kwargs,
    )


def _service(kb: InMemoryKnowledgeLookup) -> AssistantService:
    # Sam pre-lookup nie potrzebuje providera LLM.
    return AssistantService(AssistantSettings(_env_file=None), None, kb)


async def _lookup(kb: InMemoryKnowledgeLookup, request: AskRequest, user_id: int | None = None):
    return await _service(kb).lookup(request, request.history, user_id=user_id)


# --- Wyszukiwanie w pamięci po rdzeniach ------------------------------------------------------


async def test_in_memory_components_part_number_first_then_category_then_description() -> None:
    kb = _catalog()
    found = await kb.search_components(
        ["NE555"], limit=10, stems=["silnik"], categories=["silnik"]
    )
    assert [c.id for c in found] == [NE555.id, STEPPER.id, DRIVER.id, MOSFET.id]


async def test_in_memory_devices_by_category_and_description() -> None:
    kb = _catalog()
    assert await kb.search_devices([], limit=3, stems=["drukark"]) == [PRINTER]
    # Kategoria przed opisem: płyta główna (kategoria) przed brakiem innych trafień.
    assert await kb.search_devices([], limit=3, stems=["płyt", "główn"]) == [MOTHERBOARD]
    assert await kb.search_devices([], limit=3, stems=["magnetron"]) == [MICROWAVE]


async def test_in_memory_instructions_by_component_then_title_then_content() -> None:
    kb = _catalog()
    found = await kb.find_instructions([1], limit=5, stems=["drukark", "silnik"])
    # 100 po komponencie, 101 i 102 po tytule (oba mają rdzeń w tytule).
    assert [i.id for i in found] == [100, 101, 102]
    assert [i.id for i in await kb.find_instructions([], limit=5, stems=["prowadnic"])] == [102]
    assert await kb.find_instructions([], limit=5) == []


# --- Kryterium akceptacji: 10 pytań z sekcji 3 raportu ---------------------------------------

REPORT_QUESTIONS: list[tuple[str, list[dict[str, str]]]] = [
    ("Co wartościowego wyjmę ze starej drukarki?", []),
    ("Mam zasilacz ATX, co z niego odzyskam?", []),
    ("Do czego mogę użyć silnika krokowego?", []),
    ("Mam Arduino Uno i kilka diod LED, co zbuduję?", []),
    ("Co to jest kondensator 100uF 25V?", []),
    ("Rozbieram mikrofalówkę Samsung, co jest w środku?", []),
    (
        "a jak go bezpiecznie wylutować?",
        [
            {"role": "user", "content": "Do czego mogę użyć silnika krokowego?"},
            {"role": "assistant", "content": "Do napędu prostych mechanizmów."},
        ],
    ),
    ("Czy z płyty głównej coś się przyda?", []),
    ("Czym zastąpić NE555?", []),
    ("Ile kosztuje ESP32 na rynku?", []),
]


async def test_report_questions_get_database_context() -> None:
    kb = _catalog()
    hits: list[str] = []
    for question, history in REPORT_QUESTIONS:
        context = await _lookup(kb, AskRequest(question=question, history=history))
        if context.components or context.devices or context.instructions:
            hits.append(question)
    assert len(hits) >= 8, f"Kontekst z bazy tylko dla {len(hits)}/10: {hits}"


async def test_report_questions_find_expected_records() -> None:
    kb = _catalog()

    printer = await _lookup(kb, AskRequest(question="Co wartościowego wyjmę ze starej drukarki?"))
    assert PRINTER in printer.devices
    assert PLOTTER in printer.instructions

    stepper = await _lookup(kb, AskRequest(question="Do czego mogę użyć silnika krokowego?"))
    assert stepper.components[0] == STEPPER
    assert STEPPER_DRIVE in stepper.instructions

    arduino = await _lookup(kb, AskRequest(question="Mam Arduino Uno i kilka diod LED, co zbuduję?"))
    assert {ATMEGA.id, LED.id} <= {c.id for c in arduino.components}
    assert BLINKER in arduino.instructions

    # Numer części nadal pierwszy, nawet gdy słowa ogólne też coś znajdują.
    ne555 = await _lookup(kb, AskRequest(question="Czym zastąpić NE555 w migaczu z diodą?"))
    assert ne555.components[0] == NE555


# --- Kontynuacje rozmowy ------------------------------------------------------------------------


async def test_follow_up_uses_general_words_from_last_user_question() -> None:
    kb = _catalog()
    request = AskRequest(
        question="a jak go bezpiecznie wylutować?",
        history=[
            {"role": "user", "content": "Co wartościowego wyjmę ze starej drukarki?"},
            {"role": "assistant", "content": "Silniki krokowe i czujniki."},
        ],
    )
    context = await _lookup(kb, request)
    assert PRINTER in context.devices
    assert PLOTTER in context.instructions


async def test_history_words_are_not_used_when_current_question_finds_something() -> None:
    kb = _catalog()
    request = AskRequest(
        question="A kondensator 100uF?",
        history=[
            {"role": "user", "content": "Co wartościowego wyjmę ze starej drukarki?"},
            {"role": "assistant", "content": "Silniki krokowe."},
        ],
    )
    context = await _lookup(kb, request)
    assert context.components == [CAP]
    assert PRINTER not in context.devices


# --- Zapas użytkownika tylko gdy pytanie go dotyczy -------------------------------------------


class _CountingKB(InMemoryKnowledgeLookup):
    def __init__(self, **kwargs) -> None:
        super().__init__(**kwargs)
        self.inventory_calls = 0

    async def get_user_inventory_summary(self, user_id: int, limit: int = 8):
        self.inventory_calls += 1
        return await super().get_user_inventory_summary(user_id, limit)


def _inventory_kb() -> _CountingKB:
    summary = UserInventorySummary(
        user_id=7, items=[UserInventoryItemInfo(part_number="NE555", name="Timer", quantity=2)]
    )
    return _CountingKB(
        components=[NE555, STEPPER], users={"janek": 7}, inventory_by_user={7: summary}
    )


async def test_inventory_skipped_when_question_is_not_about_it() -> None:
    kb = _inventory_kb()
    context = await _lookup(
        kb,
        AskRequest(question="Do czego mogę użyć silnika krokowego?", include_inventory=True),
        user_id=7,
    )
    assert kb.inventory_calls == 0
    assert context.inventory is None
    assert context.components == [STEPPER]


async def test_inventory_included_when_question_is_about_it() -> None:
    kb = _inventory_kb()
    context = await _lookup(
        kb, AskRequest(question="Co mogę zbudować z tego co mam?", include_inventory=True), user_id=7
    )
    assert kb.inventory_calls == 1
    assert context.inventory is not None
    assert context.inventory.items[0].part_number == "NE555"


async def test_inventory_not_fetched_without_include_flag() -> None:
    kb = _inventory_kb()
    await _lookup(kb, AskRequest(question="Co mogę zbudować?"), user_id=7)
    assert kb.inventory_calls == 0
