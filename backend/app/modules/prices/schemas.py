"""Schematy Pydantic v2 modułu `prices` (wycena: mediany, podaż i popyt)."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

PriceItemType = Literal["component", "device"]
PricePeriod = Literal["week", "month", "all"]


class PeriodMedian(BaseModel):
    """Mediana cen sprzedaży w jednym okresie (wiersz z `price_stats`)."""

    median_price: float | None
    sales_count: int
    computed_at: datetime


class Medians(BaseModel):
    """Mediany dla tygodnia, miesiąca i całej historii; `None`, gdy jeszcze nie przeliczono."""

    week: PeriodMedian | None = None
    month: PeriodMedian | None = None
    all: PeriodMedian | None = None


class Supply(BaseModel):
    """Podaż: osoby z elementem w publicznym zapasie i aktywne ogłoszenia give/sell/trade."""

    inventory_users: int
    listings: int


class Demand(BaseModel):
    """Popyt: aktywne ogłoszenia `seek`."""

    listings: int


class PriceInfo(BaseModel):
    item_type: PriceItemType
    item_id: int
    medians: Medians
    supply: Supply
    demand: Demand


class Sale(BaseModel):
    """Jedna sprzedaż: data zamknięcia ogłoszenia i faktyczna cena (oddane za darmo mają 0)."""

    sold_at: datetime
    price: float
    listing_type: Literal["give", "sell", "trade", "seek"]


class PriceHistory(BaseModel):
    """Historia sprzedaży przedmiotu od najstarszej, do wykresu cen w czasie."""

    item_type: PriceItemType
    item_id: int
    sales: list[Sale]
