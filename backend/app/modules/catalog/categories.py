"""Taksonomia dwupoziomowa kategorii katalogu (poziom ogólny -> kategoria szczegółowa)."""

from collections.abc import Sequence
from typing import Literal

from app.modules.catalog.schemas import CategoryGroupOut

ItemKind = Literal["device", "component"]
OTHER_GROUP = "Inne"

_DEVICE_GROUPS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "Komputery i peryferia",
        (
            "laptop",
            "komputer jednopłytkowy",
            "klawiatura",
            "trackball",
            "komputer",
            "monitor",
            "drukarka",
            "skaner",
            "mysz",
            "serwer",
        ),
    ),
    (
        "Audio i muzyka",
        (
            "wzmacniacz",
            "wzmacniacz słuchawkowy",
            "słuchawki",
            "syntezator",
            "efekt gitarowy",
            "głośnik",
            "odtwarzacz",
            "radio",
            "mikser",
        ),
    ),
    (
        "Mobilne i sieciowe",
        (
            "telefon",
            "smartwatch",
            "czytnik e-book",
            "router",
            "tablet",
            "switch",
            "modem",
            "access point",
        ),
    ),
    (
        "Warsztat i elektronika",
        (
            "lutownica",
            "płytka rozwojowa",
            "zasilacz",
            "zasilacz laboratoryjny",
            "multimetr",
            "oscyloskop",
            "stacja lutownicza",
        ),
    ),
    (
        "Rozrywka i RTV",
        (
            "konsola",
            "kontroler do gier",
            "telewizor",
            "kamera",
            "aparat",
        ),
    ),
)

_COMPONENT_GROUPS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "Układy cyfrowe i logika",
        ("mikrokontroler", "procesor", "pamięć", "układ scalony", "logika", "fpga"),
    ),
    (
        "Półprzewodniki dyskretne",
        ("tranzystor", "dioda", "tyrystor", "triak", "optoelektronika", "led"),
    ),
    (
        "Zasilanie i moc",
        ("zasilanie", "stabilizator", "przetwornica", "regulator", "bezpiecznik", "akumulator", "ogniwo"),
    ),
    (
        "Czujniki i komunikacja",
        ("czujnik", "interfejs", "moduł radiowy", "komunikacja", "rf", "antena"),
    ),
    (
        "Audio i analog",
        ("audio", "wzmacniacz", "wzmacniacz operacyjny", "przetwornik"),
    ),
    (
        "Elementy pasywne i elektromechanika",
        (
            "rezystor",
            "kondensator",
            "cewka",
            "dławik",
            "transformator",
            "przekaźnik",
            "złącze",
            "przełącznik",
            "kwarc",
            "oscylator",
            "silnik",
            "wentylator",
        ),
    ),
)

_GROUPS_BY_KIND: dict[ItemKind, tuple[tuple[str, tuple[str, ...]], ...]] = {
    "device": _DEVICE_GROUPS,
    "component": _COMPONENT_GROUPS,
}


def _category_to_group_map(kind: ItemKind) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for group_name, categories in _GROUPS_BY_KIND[kind]:
        for category in categories:
            mapping[category.casefold()] = group_name
    return mapping


_LOOKUP_BY_KIND: dict[ItemKind, dict[str, str]] = {
    "device": _category_to_group_map("device"),
    "component": _category_to_group_map("component"),
}


def group_for_category(kind: ItemKind, category: str | None) -> str:
    """Zwraca nazwę grupy nadrzędnej dla kategorii (case-insensitive) lub `'Inne'`."""
    if category is None:
        return OTHER_GROUP
    normalized = category.strip().casefold()
    if not normalized:
        return OTHER_GROUP
    return _LOOKUP_BY_KIND[kind].get(normalized, OTHER_GROUP)


def is_other_group(group_name: str) -> bool:
    """Czy nazwa grupy odpowiada grupie domyślnej `'Inne'`."""
    return group_name.strip().casefold() == OTHER_GROUP.casefold()


def _dedupe_clean(raw_categories: Sequence[str | None]) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in raw_categories:
        if raw is None:
            continue
        value = raw.strip()
        if not value:
            continue
        key = value.casefold()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(value)
    return cleaned


def build_category_tree(kind: ItemKind, raw_categories: Sequence[str | None]) -> list[CategoryGroupOut]:
    """Grupuje surowe kategorie z bazy w niepuste grupy ogólne w stałej kolejności."""
    buckets: dict[str, list[str]] = {group_name: [] for group_name, _ in _GROUPS_BY_KIND[kind]}
    buckets[OTHER_GROUP] = []

    for cat in _dedupe_clean(raw_categories):
        buckets[group_for_category(kind, cat)].append(cat)

    ordered_names = [name for name, _ in _GROUPS_BY_KIND[kind]] + [OTHER_GROUP]
    return [
        CategoryGroupOut(name=name, categories=sorted(buckets[name], key=str.casefold))
        for name in ordered_names
        if buckets[name]
    ]


def categories_for_group(
    kind: ItemKind, group_name: str, all_raw_categories: Sequence[str | None]
) -> list[str]:
    """Zwraca surowe kategorie należące do podanej grupy (w tym nieprzypisane dla `'Inne'`)."""
    target = group_name.strip()
    if not target:
        return []

    canonical_group: str | None = None
    if is_other_group(target):
        canonical_group = OTHER_GROUP
    else:
        for defined_name, _ in _GROUPS_BY_KIND[kind]:
            if defined_name.casefold() == target.casefold():
                canonical_group = defined_name
                break

    if canonical_group is None:
        return []

    return [
        cat
        for cat in _dedupe_clean(all_raw_categories)
        if group_for_category(kind, cat) == canonical_group
    ]
