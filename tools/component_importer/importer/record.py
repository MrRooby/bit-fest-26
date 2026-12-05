"""Wspólny format rekordu komponentu, niezależny od źródła."""

from dataclasses import dataclass, replace

# Kolejność od najbardziej do najmniej restrykcyjnej licencji. Przy łączeniu
# rekordów z kilku źródeł zostaje bardziej restrykcyjne, żeby nie zaniżyć wymagań.
SOURCE_PRIORITY = ("kicad", "wikidata")


@dataclass(frozen=True)
class ComponentRecord:
    part_number: str
    name: str
    manufacturer: str | None
    category: str | None
    description: str | None
    manufacturer_doc_url: str | None
    source: str
    source_url: str | None

    def with_changes(self, **changes) -> "ComponentRecord":
        return replace(self, **changes)
