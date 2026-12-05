"""Adapter katalogu VLM oparty na wspólnej Warstwie A (`app.core.knowledge_index`)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol

from app.core.knowledge_index.indexer import KnowledgeIndex
from app.modules.identification.catalog import (
    ComponentMatch,
    DeviceMatch,
    KnownDeviceComponent,
)


class _CatalogByIdBackend(Protocol):
    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None: ...

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None: ...

    async def get_component_by_id(self, component_id: int) -> ComponentMatch | None: ...

    async def get_device_by_id(self, device_id: int) -> DeviceMatch | None: ...

    async def aclose(self) -> None: ...


class IndexedCatalogLookup:
    """`CatalogLookup` łączący Warstwę A w RAM z odczytem po ID z MariaDB."""

    def __init__(
        self, base: _CatalogByIdBackend, knowledge_index: KnowledgeIndex
    ) -> None:
        self._base = base
        self._index = knowledge_index

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        """Dopasowuje oznaczenie przez Warstwę A i pobiera pełny rekord z MariaDB po ID."""
        if not self._index.symbolic_ready:
            return await self._base.find_component(part_number, manufacturer)

        match = self._index.symbolic.find_component_match(
            part_number, manufacturer=manufacturer
        )
        if match is None:
            return None
        return await self._base.get_component_by_id(match.component_id)

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        """Dopasowuje urządzenie przez Warstwę A i pobiera rekord z BOM-em po ID."""
        if not self._index.symbolic_ready:
            return await self._base.find_device(manufacturer, model)

        match = self._index.symbolic.find_device_match(
            manufacturer=manufacturer, model=model
        )
        if match is None:
            return None
        return await self._base.get_device_by_id(match.device_id)

    async def find_devices_by_components(
        self, component_ids: Sequence[int], min_overlap: int = 2
    ) -> list[DeviceMatch]:
        """Odwrotny BOM przez Warstwę A — pobiera dopasowane urządzenia po ID."""
        if not self._index.symbolic_ready:
            return []

        overlaps = self._index.symbolic.find_devices_by_components(
            component_ids, min_overlap=min_overlap
        )
        devices: list[DeviceMatch] = []
        for overlap in overlaps:
            dev = await self._base.get_device_by_id(overlap.device_id)
            if dev is not None:
                devices.append(dev)
        return devices

    async def find_component_candidates(
        self, query: str, limit: int = 3
    ) -> list[ComponentMatch]:
        """Zwraca przybliżonych kandydatów komponentów z Warstwy A po ID z MariaDB."""
        if not self._index.symbolic_ready:
            return []
        candidate_ids = self._index.symbolic.find_component_candidates(
            query, limit=limit
        )
        matches: list[ComponentMatch] = []
        for cid in candidate_ids:
            comp = await self._base.get_component_by_id(cid)
            if comp is not None:
                matches.append(comp)
        return matches

    async def find_category_components(
        self, category: str, limit: int = 5
    ) -> list[KnownDeviceComponent]:
        """Zwraca typowe komponenty dla kategorii urządzenia na bazie BOM-ów w Warstwie A."""
        if not self._index.symbolic_ready:
            return []
        entries = self._index.symbolic.find_category_components(category, limit=limit)
        components: list[KnownDeviceComponent] = []
        for cid, _count in entries:
            comp = await self._base.get_component_by_id(cid)
            if comp is not None:
                components.append(
                    KnownDeviceComponent(
                        component_id=comp.id,
                        part_number=comp.part_number,
                        name=comp.name,
                        manufacturer=comp.manufacturer,
                        category=comp.category,
                        quantity=1,
                        trust_points=comp.trust_points,
                    )
                )
        return components

    async def aclose(self) -> None:
        """Zamyka wyłącznie bazowy katalog (nie zamyka współdzielonego indeksu)."""
        if hasattr(self._base, "aclose"):
            await self._base.aclose()
