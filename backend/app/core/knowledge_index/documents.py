"""Teksty rekordów do embeddingów (Warstwa B): krótko i jednolicie.

- urządzenie: `producent model · kategoria · nazwy handlowe · opis · podzespoły: ...`,
- komponent: `oznaczenie · nazwa · kategoria · producent · opis`,
- instrukcja: `tytuł · treść`, długa dzielona na fragmenty ~500 znaków z nakładką ~50,
  klucz fragmentu `instruction:<id>:<n>`.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal

ItemType = Literal["component", "device", "instruction"]
ITEM_TYPES: tuple[ItemType, ...] = ("component", "device", "instruction")

SEPARATOR = " · "
MAX_DESCRIPTION_CHARS = 600
MAX_DEVICE_COMPONENT_NAMES = 25
CHUNK_CHARS = 500
CHUNK_OVERLAP = 50


@dataclass(frozen=True, slots=True)
class IndexDocument:
    key: str
    item_type: ItemType
    item_id: int
    text: str


def _clean(value: Any) -> str:
    return " ".join(str(value).split()) if value is not None else ""


def _join(parts: Iterable[str]) -> str:
    return SEPARATOR.join(p for p in parts if p)


def _cap(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[:limit].rstrip()


def component_document(row: Mapping[str, Any]) -> IndexDocument:
    part_number = _clean(row.get("part_number"))
    name = _clean(row.get("name"))
    text = _join(
        (
            part_number,
            name if name.casefold() != part_number.casefold() else "",
            _clean(row.get("category")),
            _clean(row.get("manufacturer")),
            _cap(_clean(row.get("description")), MAX_DESCRIPTION_CHARS),
        )
    )
    item_id = int(row["id"])
    return IndexDocument(f"component:{item_id}", "component", item_id, text)


def device_document(
    row: Mapping[str, Any],
    trade_names: Sequence[str] = (),
    component_names: Sequence[str] = (),
) -> IndexDocument:
    names = list(dict.fromkeys(n for raw in component_names if (n := _clean(raw))))
    parts_text = ", ".join(names[:MAX_DEVICE_COMPONENT_NAMES])
    text = _join(
        (
            _clean(f"{_clean(row.get('manufacturer'))} {_clean(row.get('model'))}"),
            _clean(row.get("category")),
            ", ".join(t for raw in trade_names if (t := _clean(raw))),
            _cap(_clean(row.get("description")), MAX_DESCRIPTION_CHARS),
            f"podzespoły: {parts_text}" if parts_text else "",
        )
    )
    item_id = int(row["id"])
    return IndexDocument(f"device:{item_id}", "device", item_id, text)


def split_chunks(text: str, size: int = CHUNK_CHARS, overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Fragmenty ~`size` znaków z nakładką `overlap`, cięte na granicy słowa, gdy się da."""
    text = text.strip()
    if len(text) <= size:
        return [text] if text else []
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(len(text), start + size)
        if end < len(text):
            space = text.rfind(" ", start + size // 2, end)
            if space > start:
                end = space
        chunks.append(text[start:end].strip())
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)
    return [c for c in chunks if c]


def instruction_documents(row: Mapping[str, Any]) -> list[IndexDocument]:
    item_id = int(row["id"])
    title = _clean(row.get("title"))
    content = _clean(row.get("content"))
    chunks = split_chunks(content) or [""]
    return [
        IndexDocument(f"instruction:{item_id}:{n}", "instruction", item_id, _join((title, chunk)))
        for n, chunk in enumerate(chunks)
    ]
