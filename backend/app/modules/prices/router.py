"""Endpointy modułu `prices` (patrz API.md)."""

from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import DbSession
from app.modules.prices.schemas import PriceHistory, PriceInfo, PriceItemType
from app.modules.prices.service import get_price_history, get_price_info

router = APIRouter(prefix="/api", tags=["prices"])


@router.get("/prices/{item_type}/{item_id}", response_model=PriceInfo)
async def read_prices(item_type: PriceItemType, item_id: int, db: DbSession) -> PriceInfo:
    """Mediany cen z `price_stats` (tydzień, miesiąc, całość) oraz podaż i popyt."""
    return await get_price_info(db, item_type, item_id)


@router.get("/prices/{item_type}/{item_id}/history", response_model=PriceHistory)
async def read_price_history(
    item_type: PriceItemType,
    item_id: int,
    db: DbSession,
    days: Annotated[int | None, Query(ge=1, le=3650, description="Tylko sprzedaże z ostatnich N dni.")] = None,
) -> PriceHistory:
    """Historia sprzedaży przedmiotu (data i cena), od najstarszej."""
    return await get_price_history(db, item_type, item_id, days)
