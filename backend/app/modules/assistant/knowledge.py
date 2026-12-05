"""Dostęp asystenta do wiedzy z bazy Elektroświadomości (tylko odczyt).

Moduł nie ma własnych tabel i nie wykonuje zapisu. Implementacja MariaDB (Etap 3) musi:
- czytać tylko `components`, `devices`, `device_trade_names`, `device_components`,
  `instructions`, `instruction_components`,
- zawsze filtrować `deleted_at IS NULL`,
- używać zapytań parametryzowanych; model nigdy nie generuje SQL.
"""

import re
from collections.abc import Iterable, Sequence
from typing import Protocol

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
    is_verified: bool = False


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
    is_verified: bool = False
    trade_names: list[str] = Field(default_factory=list)
    components: list[DeviceComponentInfo] = Field(default_factory=list)


class InstructionInfo(BaseModel):
    """Instrukcja craftowania z `instructions` i jej wymaganymi komponentami."""

    id: int
    title: str
    content: str
    component_ids: list[int] = Field(default_factory=list)


class AssistantKnowledgeLookup(Protocol):
    """Interfejs tylko do odczytu, z którego korzysta serwis asystenta."""

    async def get_component(self, component_id: int) -> ComponentInfo | None: ...

    async def get_device(self, device_id: int) -> DeviceInfo | None: ...

    async def search_components(self, terms: Sequence[str], limit: int) -> list[ComponentInfo]:
        """Komponenty, których `part_number` lub `name` pasuje do któregoś z terminów."""
        ...

    async def search_devices(self, terms: Sequence[str], limit: int) -> list[DeviceInfo]:
        """Urządzenia, których `model` lub nazwa handlowa pasuje do któregoś z terminów."""
        ...

    async def find_instructions(
        self, component_ids: Sequence[int], limit: int
    ) -> list[InstructionInfo]:
        """Instrukcje wymagające któregoś z podanych komponentów."""
        ...


_NORMALIZE_RE = re.compile(r"[\s\-_./]+")


def normalize_term(value: str) -> str:
    """Ujednolica oznaczenia do porównań: bez wielkości liter, spacji i myślników."""
    return _NORMALIZE_RE.sub("", value).casefold()


def _matches(term: str, candidates: Iterable[str | None]) -> bool:
    return any(c and term in normalize_term(c) for c in candidates)


class InMemoryKnowledgeLookup:
    """Implementacja w pamięci: do testów i demo przed podpięciem MariaDB."""

    def __init__(
        self,
        *,
        components: Sequence[ComponentInfo] = (),
        devices: Sequence[DeviceInfo] = (),
        instructions: Sequence[InstructionInfo] = (),
    ) -> None:
        self._components = {c.id: c for c in components}
        self._devices = {d.id: d for d in devices}
        self._instructions = list(instructions)

    async def get_component(self, component_id: int) -> ComponentInfo | None:
        return self._components.get(component_id)

    async def get_device(self, device_id: int) -> DeviceInfo | None:
        return self._devices.get(device_id)

    async def search_components(self, terms: Sequence[str], limit: int) -> list[ComponentInfo]:
        keys = [normalize_term(t) for t in terms if normalize_term(t)]
        found = [
            c
            for c in self._components.values()
            if any(_matches(k, (c.part_number, c.name)) for k in keys)
        ]
        return found[:limit]

    async def search_devices(self, terms: Sequence[str], limit: int) -> list[DeviceInfo]:
        keys = [normalize_term(t) for t in terms if normalize_term(t)]
        found = [
            d
            for d in self._devices.values()
            if any(_matches(k, (d.model, *d.trade_names)) for k in keys)
        ]
        return found[:limit]

    async def find_instructions(
        self, component_ids: Sequence[int], limit: int
    ) -> list[InstructionInfo]:
        wanted = set(component_ids)
        found = [i for i in self._instructions if wanted.intersection(i.component_ids)]
        return found[:limit]
