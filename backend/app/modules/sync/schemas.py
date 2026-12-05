"""Schematy Pydantic v2 modułu `sync` (paczki do pracy lokalnej).

Wiersze zawierają też miękko usunięte rekordy (`deleted_at` ustawione), żeby aplikacja mogła
je usunąć u siebie.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, computed_field

from app.core.trust import TrustRank, trust_rank


class _Row(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    updated_at: datetime
    deleted_at: datetime | None


class _Trusted(_Row):
    trust_points: int

    @computed_field  # type: ignore[prop-decorator]
    @property
    def trust_rank(self) -> TrustRank:
        return trust_rank(self.trust_points)


class SyncComponent(_Trusted):
    id: int
    part_number: str
    name: str
    manufacturer: str | None
    category: str | None
    description: str | None
    manufacturer_doc_url: str | None
    alldatasheet_url: str | None
    created_by: int
    created_at: datetime


class SyncDevice(_Trusted):
    id: int
    manufacturer: str
    model: str
    category: str | None
    description: str | None
    manufacturer_doc_url: str | None
    created_by: int
    created_at: datetime


class SyncTradeName(_Row):
    id: int
    device_id: int
    trade_name: str


class SyncEan(_Row):
    id: int
    device_id: int
    ean: str


class SyncDeviceComponent(_Row):
    device_id: int
    component_id: int
    quantity: int


class SyncImage(_Row):
    """Zdjęcie w paczce: plik jako base64 (`null` dla usuniętych), z atrybucją."""

    id: int
    item_type: Literal["component", "device"]
    item_id: int
    mime_type: str
    data_base64: str | None
    source_url: str | None
    author: str | None
    license: str | None
    created_at: datetime


class SyncInstruction(_Row):
    id: int
    title: str
    content: str
    author_id: int
    created_at: datetime


class SyncInstructionComponent(_Row):
    instruction_id: int
    component_id: int
    quantity: int


class _SyncBase(BaseModel):
    since: datetime | None
    # Znacznik do następnego wywołania (`?since=<cursor>`): czas serwera bazy w chwili pobrania.
    cursor: datetime


class CatalogSync(_SyncBase):
    components: list[SyncComponent]
    devices: list[SyncDevice]
    device_trade_names: list[SyncTradeName]
    device_eans: list[SyncEan]
    device_components: list[SyncDeviceComponent]
    # `null`, gdy zdjęcia nie były zamówione (`images=false`).
    images: list[SyncImage] | None


class InstructionsSync(_SyncBase):
    instructions: list[SyncInstruction]
    instruction_components: list[SyncInstructionComponent]
