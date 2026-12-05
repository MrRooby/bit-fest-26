"""Schematy Pydantic v2 modułu `inventory` (zapas i usterki egzemplarzy)."""

from datetime import datetime

from pydantic import BaseModel, Field


class ComponentRef(BaseModel):
    id: int
    part_number: str
    name: str


class DeviceRef(BaseModel):
    id: int
    manufacturer: str
    model: str


class FaultOut(BaseModel):
    id: int
    inventory_item_id: int | None
    listing_id: int | None
    component_id: int | None
    description: str
    created_at: datetime


class InventoryItemOut(BaseModel):
    """Pozycja zapasu: dokładnie jedno z `component` / `device`, z usterkami egzemplarza."""

    id: int
    component: ComponentRef | None
    device: DeviceRef | None
    quantity: int
    is_public: bool
    faults: list[FaultOut]
    created_at: datetime
    updated_at: datetime


class InventoryItemCreate(BaseModel):
    """Dodanie do zapasu: podaj dokładnie jedno z `component_id` / `device_id`."""

    component_id: int | None = None
    device_id: int | None = None
    quantity: int = Field(default=1, ge=1)
    is_public: bool = True


class InventoryItemUpdate(BaseModel):
    quantity: int | None = Field(default=None, ge=1)
    is_public: bool | None = None


class FaultCreate(BaseModel):
    description: str = Field(min_length=1)
    component_id: int | None = None


class BuildableInstruction(BaseModel):
    """Instrukcja z udziałem posiadanych komponentów (np. 3 z 4)."""

    instruction_id: int
    title: str
    required_count: int
    owned_count: int
    percent: int
