"""Słowa ogólne z pytania do pre-lookupu: tokenizacja, stop-słowa, rdzenie, synonimy kategorii.

Numery części wyciąga `service.extract_search_terms`. Ten moduł obsługuje zwykłe słowa
("drukarka", "silnik krokowy", "płyta główna"), żeby pytania bez oznaczeń części też
trafiały w rekordy z bazy (po `category`, `name`, `description`, tytułach instrukcji).
"""

import re
from dataclasses import dataclass, field

MAX_GENERAL_TERMS = 6
MIN_STEM_CHARS = 4
_MIN_WORD_CHARS = 3
_MAX_WORD_CHARS = 40

_WORD_RE = re.compile(r"\w+")

# Końcówki fleksyjne od najdłuższej. Celowo bez długich końcówek przymiotnikowych
# typu "owego", bo "krokowego" -> "krok" trafiałoby w "Krok 1" w treści instrukcji.
_SUFFIXES: tuple[str, ...] = tuple(
    sorted(
        (
            "ami", "ach", "ego", "emu", "ych", "ymi", "imi", "iem",
            "ów", "om", "ej", "ym", "im", "ie", "em",
            "ą", "ę", "a", "e", "i", "y", "u", "o",
        ),
        key=len,
        reverse=True,
    )
)

# Bezokoliczniki to czynności z pytania ("wylutować", "zastąpić"), nie nazwy części.
_INFINITIVE_RE = re.compile(r"(?:a|i|e|y|ą|u)ć$")

_STOPWORDS = frozenset(
    """
    a aby ale albo ani bardzo bez będzie bo by być był była było były
    co coś czy czym czego czemu dla do dlaczego gdy gdzie go i ich ile im
    jak jaka jakie jaki jakiś jakieś jako je jej jest jeszcze już
    kiedy kilka kilku która które który ktoś która
    lub ma mają mam mamy mi mnie mną mogę może można mój moja moje moich moim
    na nad nam nas nic nie niego niej nim no o od oraz po pod przez przy
    się są ta tak tam te tego tej ten to tu tym ty u w we więc z za ze że żeby
    tylko także też bym byś jego jakby lepiej dobrze dobry dobra dobre
    stary stara stare starej starego starym starych nowy nowa nowe
    coś cos środku środek wewnątrz środka
    wartościowego wartościowe wartościowy wartość warto
    wyjmę wyjąć odzyskam odzyskać zbuduję zbudować zrobię zrobić użyć użyję
    przyda przydać przydadzą przydatne rozbieram rozebrałem rozebrać mieć
    kosztuje kosztują koszt cena ceny cenie rynku rynek kupić kupię sprzedać
    bezpiecznie bezpieczny jest są był była
    część części częścią elementy element rzeczy rzecz urządzenie urządzenia urządzeniu urządzeń
    projekt projekty pomysł pomysły zastąpić zamiennik zamienniki
    pytanie odpowiedź proszę dzięki dziękuję hej cześć witam
    ledwo
    """.split()
)

# Rdzeń (prefiks po sprowadzeniu do rdzenia) -> kategoria komponentu ze słownika DB.md.
CATEGORY_SYNONYMS: dict[str, str] = {
    # mikrokontroler
    "mikrokontroler": "mikrokontroler",
    "arduin": "mikrokontroler",
    "atmeg": "mikrokontroler",
    "attiny": "mikrokontroler",
    # procesor
    "procesor": "procesor",
    "cpu": "procesor",
    # pamięć
    "pamię": "pamięć",
    "eeprom": "pamięć",
    # wzmacniacz
    "wzmacniacz": "wzmacniacz",
    # zasilanie
    "zasilacz": "zasilanie",
    "zasilan": "zasilanie",
    "ładowark": "zasilanie",
    "stabilizator": "zasilanie",
    "przetwornic": "zasilanie",
    "atx": "zasilanie",
    # interfejs
    "interfejs": "interfejs",
    "usb": "interfejs",
    "uart": "interfejs",
    # audio
    "audio": "audio",
    "głośnik": "audio",
    "dźwięk": "audio",
    "mikrofon": "audio",
    # moduł radiowy
    "radio": "moduł radiowy",
    "wifi": "moduł radiowy",
    "bluetooth": "moduł radiowy",
    # układ scalony
    "scalon": "układ scalony",
    "chip": "układ scalony",
    # tranzystor
    "tranzystor": "tranzystor",
    "mosfet": "tranzystor",
    # dioda
    "diod": "dioda",
    "led": "dioda",
    # kondensator
    "kondensator": "kondensator",
    "elektrolit": "kondensator",
    # rezystor
    "rezystor": "rezystor",
    "opornik": "rezystor",
    "potencjometr": "rezystor",
    # cewka
    "cewk": "cewka",
    "dławik": "cewka",
    # transformator
    "transformator": "transformator",
    "trafo": "transformator",
    # przekaźnik
    "przekaźnik": "przekaźnik",
    # czujnik
    "czujnik": "czujnik",
    "sensor": "czujnik",
    "termometr": "czujnik",
    # wyświetlacz
    "wyświetlacz": "wyświetlacz",
    "ekran": "wyświetlacz",
    "lcd": "wyświetlacz",
    "oled": "wyświetlacz",
    # złącze
    "złącz": "złącze",
    "gniazd": "złącze",
    "konektor": "złącze",
    # silnik
    "silnik": "silnik",
    "silniczek": "silnik",
    "krokow": "silnik",
    "stepper": "silnik",
    "serwo": "silnik",
    "wentylator": "silnik",
    # moduł
    "moduł": "moduł",
}

# Krótkie słowa (3 litery) przepuszczane także małymi literami.
_SHORT_WORDS = frozenset(k for k in CATEGORY_SYNONYMS if len(k) == _MIN_WORD_CHARS)

_INVENTORY_RE = re.compile(
    r"\b(?:mój|moj|moja|moje|moich|moim|moją|mam|mamy|posiadam|zapas\w*|magazyn\w*|"
    r"zbuduj\w*|zbuduję|zbudować|zrobi\w*|zrobię|złożę|złożyć|"
    r"co\s+mogę\s+zbudować|z\s+tego\s+co\s+mam)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class GeneralTerms:
    """Rdzenie słów ogólnych i kategorie komponentów wynikające ze słownika synonimów."""

    stems: list[str] = field(default_factory=list)
    categories: list[str] = field(default_factory=list)

    def __bool__(self) -> bool:
        return bool(self.stems or self.categories)


def stem_word(word: str) -> str:
    """Obcina jedną typową polską końcówkę, jeśli rdzeń ma co najmniej MIN_STEM_CHARS znaków."""
    lowered = word.casefold()
    for suffix in _SUFFIXES:
        if lowered.endswith(suffix) and len(lowered) - len(suffix) >= MIN_STEM_CHARS:
            return lowered[: -len(suffix)]
    return lowered


def category_for_word(word: str) -> str | None:
    """Kategoria komponentu ze słownika synonimów (najdłuższy klucz będący prefiksem
    słowa albo jego rdzenia)."""
    lowered = word.casefold()
    forms = (lowered, stem_word(lowered))
    best: str | None = None
    for key in CATEGORY_SYNONYMS:
        if any(f.startswith(key) for f in forms) and (best is None or len(key) > len(best)):
            best = key
    return CATEGORY_SYNONYMS[best] if best is not None else None


def extract_general_terms(text: str, *, limit: int = MAX_GENERAL_TERMS) -> GeneralTerms:
    """Wyciąga rdzenie zwykłych słów (bez stop-słów i tokenów z cyframi) oraz kategorie."""
    stems: list[str] = []
    categories: list[str] = []
    for match in _WORD_RE.finditer(text):
        token = match.group(0)
        if any(ch.isdigit() or ch == "_" for ch in token):
            continue
        lowered = token.casefold()
        if not (_MIN_WORD_CHARS <= len(lowered) <= _MAX_WORD_CHARS) or lowered in _STOPWORDS:
            continue
        if len(lowered) == _MIN_WORD_CHARS and not (token.isupper() or lowered in _SHORT_WORDS):
            continue
        stem = stem_word(lowered)
        category = category_for_word(lowered)
        if category is None and _INFINITIVE_RE.search(lowered):
            continue
        if category is not None and category not in categories:
            categories.append(category)
        if stem not in stems and len(stems) < limit:
            stems.append(stem)
    return GeneralTerms(stems=stems, categories=categories)


def question_mentions_inventory(text: str) -> bool:
    """Heurystyka: czy pytanie dotyczy zapasu użytkownika ("mam", "mój", "co zbuduję"...)."""
    return bool(_INVENTORY_RE.search(text))
