"""Łączenie rekordów z wielu źródeł w jeden zestaw bez duplikatów."""

from collections import defaultdict
from typing import Iterable

from importer.record import SOURCE_PRIORITY, ComponentRecord


def _key_part(part: str) -> str:
    return "".join(part.split()).upper()


def _key_manufacturer(manufacturer: str | None) -> str | None:
    return " ".join(manufacturer.split()).casefold() if manufacturer else None


def _rank(record: ComponentRecord) -> tuple:
    """Lepszy rekord = ma link do producenta, potem dłuższy opis, potem źródło wg priorytetu."""
    source_rank = SOURCE_PRIORITY.index(record.source) if record.source in SOURCE_PRIORITY else len(SOURCE_PRIORITY)
    return (
        record.manufacturer_doc_url is None,
        -len(record.description or ""),
        source_rank,
        record.source_url or "",
    )


def _merge(group: list[ComponentRecord]) -> ComponentRecord:
    group = sorted(group, key=_rank)
    best = group[0]
    filled = {}
    for field in ("description", "manufacturer_doc_url", "category"):
        if getattr(best, field) is None:
            filled[field] = next((getattr(r, field) for r in group if getattr(r, field)), None)
    # Gdy rekord powstał z kilku źródeł, zostaje źródło o bardziej restrykcyjnej licencji.
    sources = {r.source for r in group}
    restrictive = next((s for s in SOURCE_PRIORITY if s in sources), best.source)
    if restrictive != best.source:
        donor = next(r for r in group if r.source == restrictive)
        filled["source"] = restrictive
        filled["source_url"] = donor.source_url
    return best.with_changes(**filled) if filled else best


def deduplicate(records: Iterable[ComponentRecord]) -> list[ComponentRecord]:
    groups: dict[tuple[str, str | None], list[ComponentRecord]] = defaultdict(list)
    for record in records:
        groups[(_key_part(record.part_number), _key_manufacturer(record.manufacturer))].append(record)

    with_manufacturer = {part for part, manufacturer in groups if manufacturer is not None}
    merged = []
    for (part, manufacturer), group in groups.items():
        # Rekord bez producenta tylko wtedy, gdy nie ma tej części z producentem.
        if manufacturer is None and part in with_manufacturer:
            continue
        merged.append(_merge(group))
    merged.sort(key=lambda r: (r.category or "", _key_part(r.part_number), r.manufacturer or ""))
    return merged
