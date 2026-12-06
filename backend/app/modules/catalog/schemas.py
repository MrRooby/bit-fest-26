"""Schematy Pydantic v2 modułu `catalog` (komponenty, urządzenia, nazwy handlowe, EAN)."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    computed_field,
    field_validator,
    model_validator,
)

from app.core.trust import TrustRank, trust_rank

DocSource = Literal["manufacturer", "alldatasheet"]
PricePeriod = Literal["week", "month", "all"]

# Link do dokumentacji: tylko http(s), długość jak w kolumnie VARCHAR(2048).
DocUrl = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2048, pattern=r"^https?://\S+$")]
Ean = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{13}$")]


def _required_not_null(model: BaseModel, fields: tuple[str, ...]) -> None:
    """W poprawce pola wymagane można pominąć, ale nie można ich wyzerować."""
    for name in fields:
        if name in model.model_fields_set and getattr(model, name) is None:
            raise ValueError(f"Pole {name} nie może być puste.")


def _empty_to_none(value: object) -> object:
    """Pusty napis w polu opcjonalnym traktujemy jak brak wartości (np. usunięcie linku)."""
    if isinstance(value, str) and not value.strip():
        return None
    return value


class _Trusted(BaseModel):
    """Wspólne: punkty zaufania i wyliczona z nich ranga."""

    model_config = ConfigDict(from_attributes=True)

    trust_points: int

    @computed_field  # type: ignore[prop-decorator]
    @property
    def trust_rank(self) -> TrustRank:
        return trust_rank(self.trust_points)


class DocLink(BaseModel):
    """Link do dokumentacji; lista zaczyna się od dokumentacji producenta."""

    source: DocSource
    url: str


class PriceOut(BaseModel):
    """Mediana cen z `price_stats` dla jednego okresu (liczona przez moduł `prices`)."""

    model_config = ConfigDict(from_attributes=True)

    period: PricePeriod
    median_price: Decimal | None
    sales_count: int
    computed_at: datetime


# --- komponenty ---


class ComponentOut(_Trusted):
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
    updated_at: datetime
    median_price: Decimal | None = None
    has_free_listing: bool = False
    active_listing_type: Literal["sell", "give", "seek", "trade"] | None = None


class ComponentDevice(_Trusted):
    """Urządzenie, w którym występuje komponent (z liczbą sztuk)."""

    id: int
    manufacturer: str
    model: str
    category: str | None
    quantity: int


class ComponentDetail(ComponentOut):
    docs: list[DocLink]
    devices: list[ComponentDevice]
    prices: list[PriceOut]


class ComponentCreate(BaseModel):
    part_number: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
    manufacturer: Annotated[str, StringConstraints(strip_whitespace=True, max_length=255)] | None = None
    category: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] | None = None
    description: str | None = None
    manufacturer_doc_url: DocUrl | None = None
    alldatasheet_url: DocUrl | None = None

    _blank = field_validator(
        "manufacturer", "category", "description", "manufacturer_doc_url", "alldatasheet_url", mode="before"
    )(_empty_to_none)


class ComponentUpdate(ComponentCreate):
    """Poprawka wpisu: zmieniane są tylko przesłane pola."""

    part_number: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)] | None = None
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)] | None = None

    @model_validator(mode="after")
    def _no_null_required(self) -> "ComponentUpdate":
        _required_not_null(self, ("part_number", "name"))
        return self


# --- urządzenia ---


class DeviceOut(_Trusted):
    id: int
    manufacturer: str
    model: str
    category: str | None
    description: str | None
    manufacturer_doc_url: str | None
    created_by: int
    created_at: datetime
    updated_at: datetime
    median_price: Decimal | None = None
    has_free_listing: bool = False
    active_listing_type: Literal["sell", "give", "seek", "trade"] | None = None


class TradeNameOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    trade_name: str


class EanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ean: str


class DeviceComponentOut(_Trusted):
    """Komponent w środku urządzenia (z liczbą sztuk)."""

    id: int
    part_number: str
    name: str
    manufacturer: str | None
    category: str | None
    quantity: int


class DeviceDetail(DeviceOut):
    docs: list[DocLink]
    trade_names: list[TradeNameOut]
    eans: list[EanOut]
    components: list[DeviceComponentOut]
    prices: list[PriceOut]


class DeviceCreate(BaseModel):
    manufacturer: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
    model: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
    category: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] | None = None
    description: str | None = None
    manufacturer_doc_url: DocUrl | None = None

    _blank = field_validator("category", "description", "manufacturer_doc_url", mode="before")(_empty_to_none)


class DeviceUpdate(DeviceCreate):
    """Poprawka wpisu: zmieniane są tylko przesłane pola."""

    manufacturer: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)] | None = None
    model: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)] | None = None

    @model_validator(mode="after")
    def _no_null_required(self) -> "DeviceUpdate":
        _required_not_null(self, ("manufacturer", "model"))
        return self


class DeviceComponentAdd(BaseModel):
    component_id: int = Field(ge=1)
    quantity: int = Field(default=1, ge=1)


class TradeNameAdd(BaseModel):
    trade_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]


class EanAdd(BaseModel):
    ean: Ean


class CategoryGroupOut(BaseModel):
    """Grupa kategorii poziomu ogólnego wraz z przypisanymi kategoriami szczegółowymi."""

    name: str
    categories: list[str]


class CatalogCategoriesOut(BaseModel):
    """Dwupoziomowe drzewo kategorii katalogu dla urządzeń i komponentów."""

    devices: list[CategoryGroupOut]
    components: list[CategoryGroupOut]
