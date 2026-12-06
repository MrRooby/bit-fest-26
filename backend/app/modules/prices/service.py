"""Logika modułu `prices`: odczyt median z `price_stats`, podaż i popyt oraz przeliczanie median.

Przeliczanie (`recompute_prices`) liczy mediany funkcją okna `MEDIAN()` w MariaDB z
`listings.sold_price` według `sold_at`, porcjami po kilka przedmiotów, z przerwami między porcjami.
"""

import asyncio
import logging
from datetime import datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import bindparam, func, or_, select, text
from sqlalchemy.dialects.mysql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import (
    Component,
    Device,
    DeviceComponent,
    InventoryItem,
    Listing,
    PriceStat,
)
from app.modules.prices.schemas import (
    Demand,
    Medians,
    PeriodMedian,
    PriceHistory,
    PriceInfo,
    PriceItemType,
    Sale,
    Supply,
)

logger = logging.getLogger(__name__)

PERIODS: tuple[str, ...] = ("week", "month", "all")
SUPPLY_TYPES = ("give", "sell", "trade")

# Kolumna w `listings` odpowiadająca typowi przedmiotu (nazwy stałe, nie od użytkownika).
_ITEM_COLUMNS: dict[str, str] = {"component": "component_id", "device": "device_id"}


# ---------------------------------------------------------------------------
# Odczyt
# ---------------------------------------------------------------------------


async def ensure_item_exists(db: AsyncSession, item_type: PriceItemType, item_id: int) -> None:
    """404, gdy komponentu / urządzenia nie ma w katalogu (albo jest usunięty)."""
    model = Component if item_type == "component" else Device
    found = await db.scalar(
        select(model.id).where(model.id == item_id, model.deleted_at.is_(None))
    )
    if found is None:
        name = "komponentu" if item_type == "component" else "urządzenia"
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma {name} o id {item_id}.")


async def get_medians(db: AsyncSession, item_type: str, item_id: int) -> Medians:
    """Gotowe mediany z `price_stats` (bez liczenia)."""
    rows = await db.scalars(
        select(PriceStat).where(PriceStat.item_type == item_type, PriceStat.item_id == item_id)
    )
    medians = Medians()
    for row in rows:
        setattr(
            medians,
            row.period,
            PeriodMedian(
                median_price=float(row.median_price) if row.median_price is not None else None,
                sales_count=row.sales_count,
                computed_at=row.computed_at,
            ),
        )
    return medians


async def _inventory_users(db: AsyncSession, item_type: PriceItemType, item_id: int) -> int:
    """Liczba osób z przedmiotem w publicznym zapasie.

    Dla komponentu liczą się też urządzenia w zapasie, które go zawierają
    (urządzenie w zapasie to zestaw jego komponentów, patrz DB.md).
    """
    if item_type == "device":
        condition = InventoryItem.device_id == item_id
    else:
        devices_with_component = select(DeviceComponent.device_id).where(
            DeviceComponent.component_id == item_id, DeviceComponent.deleted_at.is_(None)
        )
        condition = or_(
            InventoryItem.component_id == item_id,
            InventoryItem.device_id.in_(devices_with_component),
        )
    count = await db.scalar(
        select(func.count(func.distinct(InventoryItem.user_id))).where(
            InventoryItem.is_public.is_(True), InventoryItem.quantity > 0, condition
        )
    )
    return int(count or 0)


async def _active_listings(
    db: AsyncSession, item_type: PriceItemType, item_id: int, types: tuple[str, ...]
) -> int:
    column = Listing.component_id if item_type == "component" else Listing.device_id
    count = await db.scalar(
        select(func.count(Listing.id)).where(
            column == item_id, Listing.is_active.is_(True), Listing.type.in_(types)
        )
    )
    return int(count or 0)


async def get_price_info(db: AsyncSession, item_type: PriceItemType, item_id: int) -> PriceInfo:
    await ensure_item_exists(db, item_type, item_id)
    return PriceInfo(
        item_type=item_type,
        item_id=item_id,
        medians=await get_medians(db, item_type, item_id),
        supply=Supply(
            inventory_users=await _inventory_users(db, item_type, item_id),
            listings=await _active_listings(db, item_type, item_id, SUPPLY_TYPES),
        ),
        demand=Demand(listings=await _active_listings(db, item_type, item_id, ("seek",))),
    )


async def get_price_history(
    db: AsyncSession, item_type: PriceItemType, item_id: int, days: int | None = None
) -> PriceHistory:
    """Sprzedaże przedmiotu (ogłoszenia z `sold_at` i `sold_price`), opcjonalnie z ostatnich `days` dni."""
    await ensure_item_exists(db, item_type, item_id)
    column = Listing.component_id if item_type == "component" else Listing.device_id
    stmt = select(Listing.sold_at, Listing.sold_price, Listing.type).where(
        column == item_id, Listing.sold_at.is_not(None), Listing.sold_price.is_not(None)
    )
    if days is not None:
        now = await db.scalar(select(func.now()))
        stmt = stmt.where(Listing.sold_at >= now - timedelta(days=days))
    rows = await db.execute(stmt.order_by(Listing.sold_at, Listing.id))
    return PriceHistory(
        item_type=item_type,
        item_id=item_id,
        sales=[Sale(sold_at=at, price=float(price), listing_type=type_) for at, price, type_ in rows],
    )


# ---------------------------------------------------------------------------
# Przeliczanie median
# ---------------------------------------------------------------------------


async def _items_to_recompute(db: AsyncSession) -> list[tuple[str, int]]:
    """Przedmioty z co najmniej jedną sprzedażą oraz te, które już mają wiersze w `price_stats`.

    Te drugie są potrzebne, żeby nadpisać nieaktualne mediany (np. ostatnia sprzedaż wypadła z tygodnia).
    """
    items: set[tuple[str, int]] = set()
    for item_type, column in (("component", Listing.component_id), ("device", Listing.device_id)):
        ids = await db.scalars(
            select(column)
            .where(column.is_not(None), Listing.sold_at.is_not(None), Listing.sold_price.is_not(None))
            .distinct()
        )
        items.update((item_type, int(i)) for i in ids)
    existing = await db.execute(select(PriceStat.item_type, PriceStat.item_id).distinct())
    items.update((t, int(i)) for t, i in existing)
    return sorted(items)


_MEDIAN_SQL = """
SELECT p.item_id, p.period, ROUND(MAX(p.med), 2) AS median_price, COUNT(*) AS sales_count
FROM (
    SELECT l.{col} AS item_id, per.period,
           MEDIAN(l.sold_price) OVER (PARTITION BY l.{col}, per.period) AS med
    FROM listings l
    JOIN (SELECT 'week' AS period, 7 AS days
          UNION ALL SELECT 'month', 30
          UNION ALL SELECT 'all', NULL) per
      ON per.days IS NULL OR l.sold_at >= :now - INTERVAL per.days DAY
    WHERE l.sold_at IS NOT NULL AND l.sold_price IS NOT NULL AND l.{col} IN :ids
) p
GROUP BY p.item_id, p.period
"""


async def _recompute_batch(
    db: AsyncSession, batch: list[tuple[str, int]], now: datetime
) -> None:
    """Liczy mediany dla porcji przedmiotów i nadpisuje wiersze w `price_stats` (jeden commit)."""
    results: dict[tuple[str, int, str], tuple[object, int]] = {
        (item_type, item_id, period): (None, 0) for item_type, item_id in batch for period in PERIODS
    }
    for item_type, column in _ITEM_COLUMNS.items():
        ids = [item_id for t, item_id in batch if t == item_type]
        if not ids:
            continue
        stmt = text(_MEDIAN_SQL.format(col=column)).bindparams(bindparam("ids", expanding=True))
        rows = await db.execute(stmt, {"ids": ids, "now": now})
        for item_id, period, median, sales in rows:
            results[(item_type, int(item_id), period)] = (median, int(sales))

    values = [
        {
            "item_type": item_type,
            "item_id": item_id,
            "period": period,
            "median_price": median,
            "sales_count": sales,
            "computed_at": now,
        }
        for (item_type, item_id, period), (median, sales) in results.items()
    ]
    stmt = insert(PriceStat).values(values)
    stmt = stmt.on_duplicate_key_update(
        median_price=stmt.inserted.median_price,
        sales_count=stmt.inserted.sales_count,
        computed_at=stmt.inserted.computed_at,
    )
    await db.execute(stmt)
    await db.commit()


async def recompute_prices(
    db: AsyncSession,
    *,
    batch_size: int = 50,
    pause_seconds: float = 0.0,
    now: datetime | None = None,
) -> int:
    """Przelicza mediany wszystkich przedmiotów ze sprzedażami; zwraca liczbę przedmiotów.

    Dla każdego przedmiotu zapisuje trzy wiersze (week, month, all); okres bez sprzedaży dostaje
    `median_price = NULL` i `sales_count = 0`. Porcje po `batch_size` przedmiotów, każda w osobnej
    transakcji, z przerwą `pause_seconds` między porcjami. `now` domyślnie z zegara bazy.
    """
    if now is None:
        now = await db.scalar(select(func.now()))
    items = await _items_to_recompute(db)
    # Zamknięcie transakcji odczytu, żeby nie trzymać jej w czasie przerw.
    await db.commit()
    for start in range(0, len(items), batch_size):
        if start and pause_seconds > 0:
            await asyncio.sleep(pause_seconds)
        await _recompute_batch(db, items[start:start + batch_size], now)
    logger.info("Przeliczono mediany cen dla %d przedmiotów.", len(items))
    return len(items)
