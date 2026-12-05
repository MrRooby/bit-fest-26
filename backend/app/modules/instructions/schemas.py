"""Schematy Pydantic v2 modułu `instructions` (instrukcje do craftowania)."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator


class RequiredComponentIn(BaseModel):
    component_id: int
    quantity: int = Field(default=1, ge=1)


def _unique_components(value: list[RequiredComponentIn] | None) -> list[RequiredComponentIn] | None:
    if value is not None:
        ids = [c.component_id for c in value]
        if len(ids) != len(set(ids)):
            raise ValueError("Każdy komponent może wystąpić w instrukcji tylko raz.")
    return value


class InstructionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    content: str = Field(min_length=1, description="Treść w Markdown.")
    components: list[RequiredComponentIn] = Field(default_factory=list)

    _check_components = field_validator("components")(_unique_components)


class InstructionUpdate(BaseModel):
    """Edycja przez autora. Podane `components` zastępują całą listę wymaganych komponentów."""

    title: str | None = Field(default=None, min_length=1, max_length=255)
    content: str | None = Field(default=None, min_length=1)
    components: list[RequiredComponentIn] | None = None

    _check_components = field_validator("components")(_unique_components)


class AuthorRef(BaseModel):
    id: int
    username: str


class RequiredComponentOut(BaseModel):
    component_id: int
    part_number: str
    name: str
    quantity: int


class ImageRef(BaseModel):
    """Zdjęcie instrukcji; plik pod `/api/images/{id}`."""

    id: int
    mime_type: str
    author: str | None
    license: str | None
    source_url: str | None


class InstructionSummary(BaseModel):
    id: int
    title: str
    author: AuthorRef
    component_count: int
    created_at: datetime
    updated_at: datetime


class InstructionOut(BaseModel):
    id: int
    title: str
    content: str
    author: AuthorRef
    components: list[RequiredComponentOut]
    images: list[ImageRef]
    created_at: datetime
    updated_at: datetime


class DeviceRefOut(BaseModel):
    id: int
    manufacturer: str
    model: str


class HolderOut(BaseModel):
    """Osoba z publicznym zapasem komponentu (luzem albo w urządzeniu `device`)."""

    username: str
    quantity: int
    device: DeviceRefOut | None


class ListingRefOut(BaseModel):
    """Aktywne ogłoszenie `give`/`sell`/`trade` z komponentem albo z urządzeniem, które go zawiera."""

    id: int
    type: str
    title: str
    username: str
    price: Decimal | None
    component_id: int | None
    device: DeviceRefOut | None
    latitude: Decimal | None
    longitude: Decimal | None


class MissingComponentOut(BaseModel):
    component_id: int
    part_number: str
    name: str
    required: int
    owned: int
    missing: int
    holders: list[HolderOut]
    listings: list[ListingRefOut]


class MissingOut(BaseModel):
    instruction_id: int
    title: str
    required_count: int
    owned_count: int
    missing: list[MissingComponentOut]

