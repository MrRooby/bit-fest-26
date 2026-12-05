"""Protokół odczytu katalogu komponentów/urządzeń (DB.md) oraz implementacja testowa."""

from collections.abc import Mapping, Sequence
from typing import Protocol

from pydantic import BaseModel, Field


def _norm(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned.casefold() if cleaned else None


class KnownDeviceComponent(BaseModel):
    """Komponent powiązany z dopasowanym urządzeniem przez `device_components`."""

    component_id: int
    part_number: str
    name: str
    manufacturer: str | None = None
    category: str | None = None
    quantity: int = Field(default=1, ge=1)
    is_verified: bool = False


class ComponentMatch(BaseModel):
    """Najlepsze dopasowanie komponentu z tabeli `components`."""

    id: int
    part_number: str
    name: str
    manufacturer: str | None = None
    category: str | None = None
    manufacturer_doc_url: str | None = None
    alldatasheet_url: str | None = None
    is_verified: bool = False
    vote_count: int = 0


class DeviceMatch(BaseModel):
    """Dopasowane urządzenie z tabeli `devices` wraz z listą `device_components`."""

    id: int
    manufacturer: str
    model: str
    category: str | None = None
    manufacturer_doc_url: str | None = None
    is_verified: bool = False
    vote_count: int = 0
    known_components: list[KnownDeviceComponent] = Field(default_factory=list)


class CatalogLookup(Protocol):
    """Interfejs tylko-do-odczytu dopasowujący wyniki VLM do rekordów z MariaDB."""

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        """Wyszukuje pojedynczy najlepszy rekord komponentu po oznaczeniu katalogowym."""
        ...

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        """Wyszukuje urządzenie po `(manufacturer, model)` lub po `device_trade_names`."""
        ...


class NullCatalogLookup:
    """Pusta implementacja katalogu (zawsze zwraca brak dopasowań)."""

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        return None

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        return None


def _rank_key(item: ComponentMatch | DeviceMatch) -> tuple[bool, int, int]:
    # Sortowanie malejące wg is_verified, następnie vote_count, przy remisie niższe id.
    return (item.is_verified, item.vote_count, -item.id)


class InMemoryCatalogLookup:
    """Testowa implementacja `CatalogLookup` działająca na danych w pamięci."""

    def __init__(
        self,
        *,
        components: Sequence[ComponentMatch] = (),
        devices: Sequence[DeviceMatch] = (),
        trade_names: Mapping[str, int] | None = None,
    ) -> None:
        self._components = list(components)
        self._devices = list(devices)
        self._devices_by_id = {device.id: device for device in self._devices}
        self._trade_names: dict[str, int] = {}
        if trade_names:
            for name, device_id in trade_names.items():
                key = _norm(name)
                if key:
                    self._trade_names[key] = device_id

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        target_part = _norm(part_number)
        if not target_part:
            return None

        matches = [
            comp for comp in self._components if _norm(comp.part_number) == target_part
        ]
        if not matches:
            return None

        target_manufacturer = _norm(manufacturer)
        if target_manufacturer:
            manufacturer_matches = [
                comp for comp in matches if _norm(comp.manufacturer) == target_manufacturer
            ]
            if manufacturer_matches:
                return max(manufacturer_matches, key=_rank_key)

        return max(matches, key=_rank_key)

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        norm_manufacturer = _norm(manufacturer)
        norm_model = _norm(model)

        if norm_manufacturer and norm_model:
            direct = [
                dev
                for dev in self._devices
                if _norm(dev.manufacturer) == norm_manufacturer
                and _norm(dev.model) == norm_model
            ]
            if direct:
                return max(direct, key=_rank_key)

        candidates: list[str] = []
        if norm_model:
            candidates.append(norm_model)
        if norm_manufacturer and norm_model:
            candidates.append(f"{norm_manufacturer} {norm_model}")

        for key in candidates:
            device_id = self._trade_names.get(key)
            if device_id is not None and device_id in self._devices_by_id:
                return self._devices_by_id[device_id]

        return None
