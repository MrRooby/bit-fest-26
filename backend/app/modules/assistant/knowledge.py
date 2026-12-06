"""Dostęp asystenta do wiedzy z bazy Elektroświadomości (tylko odczyt).

Moduł nie ma własnych tabel i nie wykonuje zapisu. Implementacja MariaDB (Etap 3) musi:
- czytać tylko `components`, `devices`, `device_trade_names`, `device_components`,
  `instructions`, `instruction_components`,
- zawsze filtrować `deleted_at IS NULL`,
- używać zapytań parametryzowanych; model nigdy nie generuje SQL.

Porównania nazw są po normalizacji `normalize_term` (małe litery, bez spacji, `-_./`).
Odpowiednik w MariaDB: `REGEXP_REPLACE(LOWER(kolumna), '[[:space:]_./-]+', '')`.
"""

import re
from collections.abc import Iterable, Mapping, Sequence
from typing import Protocol, runtime_checkable

from pydantic import BaseModel, Field


class ComponentInfo(BaseModel):
    """Komponent z tabeli `components`."""

    id: int
    part_number: str
    name: str
    manufacturer: str | None = None
    category: str | None = None
    description: str | None = None
    manufacturer_doc_url: str | None = None
    alldatasheet_url: str | None = None
    trust_points: int = Field(default=0, ge=0)


class DeviceComponentInfo(BaseModel):
    """Komponent obecny w urządzeniu (`device_components`)."""

    component: ComponentInfo
    quantity: int = 1


class DeviceInfo(BaseModel):
    """Urządzenie z `devices` z nazwami handlowymi i znanymi podzespołami."""

    id: int
    manufacturer: str
    model: str
    category: str | None = None
    description: str | None = None
    manufacturer_doc_url: str | None = None
    trust_points: int = Field(default=0, ge=0)
    trade_names: list[str] = Field(default_factory=list)
    components: list[DeviceComponentInfo] = Field(default_factory=list)


class InstructionInfo(BaseModel):
    """Instrukcja craftowania z `instructions` i jej wymaganymi komponentami."""

    id: int
    title: str
    content: str
    component_ids: list[int] = Field(default_factory=list)


class UserInventoryItemInfo(BaseModel):
    """Pozycja zapasu użytkownika (komponent luzem albo z rozbiórki urządzenia)."""

    part_number: str
    name: str
    quantity: int = Field(default=1, ge=1)
    from_device: str | None = None


class MissingComponentInfo(BaseModel):
    """Brakujący komponent do wykonania instrukcji wraz z podażą w społeczności."""

    component_id: int
    part_number: str
    name: str
    required_qty: int = Field(ge=1)
    owned_qty: int = Field(default=0, ge=0)
    missing_qty: int = Field(ge=1)
    public_holders_count: int = Field(default=0, ge=0)
    active_listings_count: int = Field(default=0, ge=0)


class BuildableProjectInfo(BaseModel):
    """Instrukcja możliwa do zbudowania w 100% lub z drobnymi brakami."""

    instruction_id: int
    title: str
    content: str
    missing_components: list[MissingComponentInfo] = Field(default_factory=list)


class UserInventorySummary(BaseModel):
    """Podsumowanie zapasu użytkownika i projektów DIY do zbudowania."""

    user_id: int
    items: list[UserInventoryItemInfo] = Field(default_factory=list)
    buildable_100: list[BuildableProjectInfo] = Field(default_factory=list)
    almost_buildable: list[BuildableProjectInfo] = Field(default_factory=list)


@runtime_checkable
class InventoryKnowledgeLookup(Protocol):
    """Interfejs tylko do odczytu zapasu użytkownika i projektów DIY."""

    async def resolve_user_id(self, username: str) -> int | None: ...

    async def get_user_inventory_summary(
        self, user_id: int, limit: int = 8
    ) -> UserInventorySummary | None: ...


class AssistantKnowledgeLookup(Protocol):
    """Interfejs tylko do odczytu, z którego korzysta serwis asystenta."""

    async def get_component(self, component_id: int) -> ComponentInfo | None: ...

    async def get_device(self, device_id: int) -> DeviceInfo | None: ...

    async def search_components(
        self,
        terms: Sequence[str],
        limit: int,
        *,
        stems: Sequence[str] = (),
        categories: Sequence[str] = (),
    ) -> list[ComponentInfo]:
        """Komponenty pasujące do pytania. Kolejność (warstwy):
        0. `part_number` równy terminowi, 1. `part_number` / `name` zawiera termin,
        2. termin zaczyna się od `part_number`, 3. `category` z listy `categories`
        albo rdzeń w `category` / `name`, 4. rdzeń w `description`.
        Rdzenie (`stems`) porównywane bez wielkości liter jako podciąg.
        """
        ...

    async def search_devices(
        self, terms: Sequence[str], limit: int, *, text: str = "", stems: Sequence[str] = ()
    ) -> list[DeviceInfo]:
        """Urządzenia pasujące do pytania. Pasuje urządzenie, gdy:
        - jego `model` lub nazwa handlowa zawiera któryś z terminów, albo
        - `model`, `manufacturer + model` lub nazwa handlowa (min. MIN_NAME_MATCH_CHARS znaków
          po normalizacji) występuje w znormalizowanym `text` (np. "PineTime", "Turris Omnia"), albo
        - któryś rdzeń występuje w `category`, `manufacturer`, `model`, nazwie handlowej
          albo `description`.
        Dłuższe dopasowanie nazwy pierwsze, potem terminy, rdzeń w nazwach/kategorii, opis.
        """
        ...

    async def find_instructions(
        self, component_ids: Sequence[int], limit: int, *, stems: Sequence[str] = ()
    ) -> list[InstructionInfo]:
        """Instrukcje wymagające któregoś z podanych komponentów albo z rdzeniem w tytule
        lub treści. Najpierw po komponentach, potem po tytule, na końcu po treści."""
        ...


@runtime_checkable
class RecordsByIdLookup(Protocol):
    """Pobieranie pełnych rekordów po `PRIMARY KEY` (ID z indeksu wiedzy), w kolejności ID."""

    async def get_components_by_ids(self, ids: Sequence[int]) -> list[ComponentInfo]: ...

    async def get_devices_by_ids(self, ids: Sequence[int]) -> list[DeviceInfo]: ...

    async def get_instructions_by_ids(self, ids: Sequence[int]) -> list[InstructionInfo]: ...


class HybridSearchResult(BaseModel):
    """Rekordy z wyszukiwania hybrydowego (Warstwa A + B), już w kolejności rankingu."""

    components: list[ComponentInfo] = Field(default_factory=list)
    devices: list[DeviceInfo] = Field(default_factory=list)
    instructions: list[InstructionInfo] = Field(default_factory=list)


@runtime_checkable
class HybridKnowledgeLookup(Protocol):
    """Opcjonalne wyszukiwanie hybrydowe. `None` = Warstwa B niedostępna: serwis wraca do
    ścieżki klasycznej (numery części z Warstwy A + słowa ogólne w SQL)."""

    async def hybrid_search(
        self,
        question: str,
        *,
        history_question: str | None = None,
        max_components: int,
        max_devices: int,
        max_instructions: int,
    ) -> HybridSearchResult | None: ...


_NORMALIZE_RE = re.compile(r"[\s\-_./]+")
# Krótsze nazwy dawałyby przypadkowe trafienia w środku zwykłych słów.
MIN_NAME_MATCH_CHARS = 4


def normalize_term(value: str) -> str:
    """Ujednolica oznaczenia do porównań: bez wielkości liter, spacji i myślników."""
    return _NORMALIZE_RE.sub("", value).casefold()


def _matches(term: str, candidates: Iterable[str | None]) -> bool:
    return any(c and term in normalize_term(c) for c in candidates)


def clean_stems(stems: Sequence[str]) -> list[str]:
    """Rdzenie do porównań bez wielkości liter (puste i powtórzone pomijane)."""
    return list(dict.fromkeys(s for raw in stems if (s := raw.strip().casefold())))


def _contains_stem(stems: Sequence[str], candidates: Iterable[str | None]) -> bool:
    return any(c and any(s in c.casefold() for s in stems) for c in candidates)


class InMemoryKnowledgeLookup:
    """Implementacja w pamięci: do testów i demo przed podpięciem MariaDB."""

    def __init__(
        self,
        *,
        components: Sequence[ComponentInfo] = (),
        devices: Sequence[DeviceInfo] = (),
        instructions: Sequence[InstructionInfo] = (),
        users: Mapping[str, int] | None = None,
        inventory_by_user: Mapping[int, UserInventorySummary] | None = None,
    ) -> None:
        self._components = {c.id: c for c in components}
        self._devices = {d.id: d for d in devices}
        self._instructions = list(instructions)
        self._users = {
            k.strip().casefold(): int(v) for k, v in (users or {}).items() if k.strip()
        }
        self._inventory_by_user = dict(inventory_by_user or {})

    async def get_component(self, component_id: int) -> ComponentInfo | None:
        return self._components.get(component_id)

    async def get_device(self, device_id: int) -> DeviceInfo | None:
        return self._devices.get(device_id)

    async def get_components_by_ids(self, ids: Sequence[int]) -> list[ComponentInfo]:
        return [self._components[i] for i in dict.fromkeys(ids) if i in self._components]

    async def get_devices_by_ids(self, ids: Sequence[int]) -> list[DeviceInfo]:
        return [self._devices[i] for i in dict.fromkeys(ids) if i in self._devices]

    async def get_instructions_by_ids(self, ids: Sequence[int]) -> list[InstructionInfo]:
        by_id = {i.id: i for i in self._instructions}
        return [by_id[i] for i in dict.fromkeys(ids) if i in by_id]

    async def search_components(
        self,
        terms: Sequence[str],
        limit: int,
        *,
        stems: Sequence[str] = (),
        categories: Sequence[str] = (),
    ) -> list[ComponentInfo]:
        keys = [normalize_term(t) for t in terms if normalize_term(t)]
        words = clean_stems(stems)
        wanted_categories = set(clean_stems(categories))
        scored: list[tuple[int, int, ComponentInfo]] = []
        for c in self._components.values():
            norm_part = normalize_term(c.part_number)
            if norm_part in keys:
                tier = 0
            elif any(_matches(k, (c.part_number, c.name)) for k in keys):
                tier = 1
            elif len(norm_part) >= MIN_NAME_MATCH_CHARS and any(
                k.startswith(norm_part) for k in keys
            ):
                tier = 2
            elif (c.category and c.category.strip().casefold() in wanted_categories) or (
                _contains_stem(words, (c.category, c.name))
            ):
                tier = 3
            elif _contains_stem(words, (c.description,)):
                tier = 4
            else:
                continue
            scored.append((tier, -c.trust_points, c))
        scored.sort(key=lambda item: (item[0], item[1], item[2].id))
        return [c for _, _, c in scored[: max(0, limit)]]

    async def search_devices(
        self, terms: Sequence[str], limit: int, *, text: str = "", stems: Sequence[str] = ()
    ) -> list[DeviceInfo]:
        keys = [normalize_term(t) for t in terms if normalize_term(t)]
        words = clean_stems(stems)
        haystack = normalize_term(text)
        scored: list[tuple[int, int, DeviceInfo]] = []
        for d in self._devices.values():
            names = (normalize_term(n) for n in (d.model, d.manufacturer + d.model, *d.trade_names))
            name_hit = max(
                (len(n) for n in names if len(n) >= MIN_NAME_MATCH_CHARS and n in haystack),
                default=0,
            )
            if name_hit or any(_matches(k, (d.model, *d.trade_names)) for k in keys):
                tier = 0
            elif _contains_stem(words, (d.category, d.manufacturer, d.model, *d.trade_names)):
                tier = 1
            elif _contains_stem(words, (d.description,)):
                tier = 2
            else:
                continue
            scored.append((name_hit, tier, d))
        scored.sort(key=lambda item: (-item[0], item[1], -item[2].trust_points, item[2].id))
        return [d for _, _, d in scored[: max(0, limit)]]

    async def find_instructions(
        self, component_ids: Sequence[int], limit: int, *, stems: Sequence[str] = ()
    ) -> list[InstructionInfo]:
        wanted = set(component_ids)
        words = clean_stems(stems)
        scored: list[tuple[int, InstructionInfo]] = []
        for i in self._instructions:
            if wanted.intersection(i.component_ids):
                tier = 0
            elif _contains_stem(words, (i.title,)):
                tier = 1
            elif _contains_stem(words, (i.content,)):
                tier = 2
            else:
                continue
            scored.append((tier, i))
        scored.sort(key=lambda item: item[0])
        return [i for _, i in scored[: max(0, limit)]]

    async def resolve_user_id(self, username: str) -> int | None:
        key = username.strip().casefold()
        if not key:
            return None
        return self._users.get(key)

    async def get_user_inventory_summary(
        self, user_id: int, limit: int = 8
    ) -> UserInventorySummary | None:
        summary = self._inventory_by_user.get(user_id)
        if summary is None:
            return None
        capped = max(0, limit)
        return summary.model_copy(
            update={
                "buildable_100": summary.buildable_100[:capped],
                "almost_buildable": summary.almost_buildable[:capped],
            }
        )
