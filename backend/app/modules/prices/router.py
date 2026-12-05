"""Endpointy modułu `prices` (patrz API.md)."""

from fastapi import APIRouter

from app.core.deps import DbSession
from app.modules.prices.schemas import PriceInfo, PriceItemType
from app.modules.prices.service import get_price_info

router = APIRouter(prefix="/api", tags=["prices"])


@router.get("/prices/{item_type}/{item_id}", response_model=PriceInfo)
async def read_prices(item_type: PriceItemType, item_id: int, db: DbSession) -> PriceInfo:
    """Mediany cen z `price_stats` (tydzień, miesiąc, całość) oraz podaż i popyt."""
    return await get_price_info(db, item_type, item_id)
