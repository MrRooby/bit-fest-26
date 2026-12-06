"""Schematy Pydantic v2 modułu `listings` (market i mapa w jednej tabeli)."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.core.trust import TrustRank
from app.modules.prices.schemas import Medians

ListingType = Literal["give", "seek", "sell", "trade"]

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Price = Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=2)]
Latitude = Annotated[Decimal, Field(ge=-90, le=90, max_digits=9, decimal_places=6)]
Longitude = Annotated[Decimal, Field(ge=-180, le=180, max_digits=9, decimal_places=6)]
Id = Annotated[int, Field(ge=1)]


class ListingCreate(BaseModel):
    """Nowe ogłoszenie. Przedmiot (komponent albo urządzenie) jest opcjonalny."""

    type: ListingType
    title: Title
    description: str | None = None
    component_id: Id | None = None
    device_id: Id | None = None
    price: Price | None = None
    latitude: Latitude | None = None
    longitude: Longitude | None = None

    @model_validator(mode="after")
    def _check(self) -> "ListingCreate":
        check_listing_fields(
            self.type, self.price, self.component_id, self.device_id, self.latitude, self.longitude
        )
        return self


class ListingUpdate(BaseModel):
    """Zmiana ogłoszenia: tylko przesłane pola. Reguły sprawdzane na stanie po zmianie."""

    type: ListingType | None = None
    title: Title | None = None
    description: str | None = None
    component_id: Id | None = None
    device_id: Id | None = None
    price: Price | None = None
    latitude: Latitude | None = None
    longitude: Longitude | None = None


def check_listing_fields(
    type_: str,
    price: Decimal | None,
    component_id: int | None,
    device_id: int | None,
    latitude: Decimal | None,
    longitude: Decimal | None,
) -> None:
    """Wspólne reguły ogłoszenia; `ValueError` z polskim opisem."""
    if price is not None and type_ != "sell":
        raise ValueError("Cenę można podać tylko w ogłoszeniu typu 'sell'.")
    if component_id is not None and device_id is not None:
        raise ValueError("Ogłoszenie dotyczy komponentu albo urządzenia, nie obu naraz.")
    if (latitude is None) != (longitude is None):
        raise ValueError("Lokalizacja wymaga obu współrzędnych: latitude i longitude.")


class SellerOut(BaseModel):
    username: str
    level: int


class ListingOut(BaseModel):
    """Ogłoszenie na liście i na mapie (z rangą zaufania)."""

    id: int
    type: ListingType
    title: str
    description: str | None
    component_id: int | None
    device_id: int | None
    price: float | None
    latitude: float | None
    longitude: float | None
    is_active: bool
    trust_points: int
    trust_rank: TrustRank
    sold_price: float | None
    sold_at: datetime | None
    buyer_username: str | None
    seller: SellerOut
    created_at: datetime
    updated_at: datetime


class ItemRef(BaseModel):
    """Przedmiot ogłoszenia z katalogu."""

    item_type: Literal["component", "device"]
    id: int
    name: str


class FaultOut(BaseModel):
    id: int
    listing_id: int
    component_id: int | None
    description: str
    created_at: datetime


class ImageRef(BaseModel):
    """Zdjęcie ogłoszenia (plik pod `url`) z atrybucją."""

    id: int
    mime_type: str
    source_url: str | None
    author: str | None
    license: str | None
    # Ścieżka do pobrania pliku (`GET /api/images/{id}?v=…`).
    url: str


class NearbyListing(ListingOut):
    """Ogłoszenie z odległością od punktu wyszukiwania."""

    distance_km: float


class NearbyCounts(BaseModel):
    give: int = 0
    sell: int = 0
    trade: int = 0
    seek: int = 0


class NearbyListings(BaseModel):
    """Aktywne ogłoszenia w promieniu od punktu: liczby według typu i najbliższe."""

    radius_km: float
    total: int
    counts: NearbyCounts
    nearest: list[NearbyListing]


class ListingDetail(ListingOut):
    """Szczegóły: usterki, zdjęcia, przedmiot i mediany jego cen z `price_stats`."""

    item: ItemRef | None
    medians: Medians | None
    faults: list[FaultOut]
    images: list[ImageRef]


class SoldIn(BaseModel):
    # Wymagana przy 'sell'; przy 'give' pomijana albo 0 (oddanie za darmo liczy się do median jako 0).
    sold_price: Price | None = None
    buyer_username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]


class FaultCreate(BaseModel):
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    component_id: Id | None = None
