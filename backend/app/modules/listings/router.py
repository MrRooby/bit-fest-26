"""Endpointy modułu `listings` (patrz API.md)."""

from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.core.trust import TrustRank
from app.modules.listings import service
from app.modules.listings.schemas import (
    FaultCreate,
    FaultOut,
    ListingCreate,
    ListingDetail,
    ListingOut,
    ListingType,
    ListingUpdate,
    NearbyListings,
    SoldIn,
)

router = APIRouter(prefix="/api", tags=["listings"])


@router.get("/listings", response_model=Page[ListingOut])
async def list_listings(
    db: DbSession,
    paging: Paging,
    type: ListingType | None = None,
    component_id: int | None = None,
    device_id: int | None = None,
    active: bool | None = None,
    trust_rank: Annotated[
        TrustRank | None, Query(description="Minimalna ranga zaufania ogłoszenia.")
    ] = None,
) -> Page[ListingOut]:
    """Lista ogłoszeń z filtrami; bez `active` zwraca aktywne i zamknięte."""
    return await service.list_listings(
        db,
        paging,
        type_=type,
        component_id=component_id,
        device_id=device_id,
        active=active,
        min_rank=trust_rank,
    )


@router.get("/listings/map", response_model=Page[ListingOut])
async def map_listings(
    db: DbSession,
    paging: Paging,
    min_lat: Annotated[float, Query(ge=-90, le=90)],
    max_lat: Annotated[float, Query(ge=-90, le=90)],
    min_lng: Annotated[float, Query(ge=-180, le=180)],
    max_lng: Annotated[float, Query(ge=-180, le=180)],
) -> Page[ListingOut]:
    """Aktywne ogłoszenia z lokalizacją w podanym obszarze mapy."""
    return await service.map_listings(
        db, paging, min_lat=min_lat, max_lat=max_lat, min_lng=min_lng, max_lng=max_lng
    )


@router.get("/listings/nearby", response_model=NearbyListings)
async def nearby_listings(
    db: DbSession,
    lat: Annotated[float, Query(ge=-90, le=90)],
    lng: Annotated[float, Query(ge=-180, le=180)],
    radius_km: Annotated[float, Query(gt=0, le=1000)] = 50,
    component_id: int | None = None,
    device_id: int | None = None,
    limit: Annotated[int, Query(ge=0, le=50)] = 5,
) -> NearbyListings:
    """Aktywne ogłoszenia w promieniu od punktu: liczby według typu i najbliższe (z odległością)."""
    return await service.nearby_listings(
        db, lat=lat, lng=lng, radius_km=radius_km, component_id=component_id, device_id=device_id, limit=limit
    )


@router.get("/listings/{listing_id}", response_model=ListingDetail)
async def read_listing(listing_id: int, db: DbSession) -> ListingDetail:
    """Szczegóły ogłoszenia: usterki, zdjęcia, przedmiot i mediany jego cen."""
    return await service.get_listing_detail(db, listing_id)


@router.post("/listings", response_model=ListingDetail, status_code=status.HTTP_201_CREATED)
async def create_listing(data: ListingCreate, db: DbSession, user: CurrentUser) -> ListingDetail:
    """Dodanie ogłoszenia (punkty `listing_added`)."""
    return await service.create_listing(db, user, data)


@router.patch("/listings/{listing_id}", response_model=ListingDetail)
async def update_listing(
    listing_id: int, data: ListingUpdate, db: DbSession, user: CurrentUser
) -> ListingDetail:
    """Edycja ogłoszenia przez autora."""
    return await service.update_listing(db, user, listing_id, data)


@router.delete("/listings/{listing_id}", status_code=status.HTTP_204_NO_CONTENT)
async def close_listing(listing_id: int, db: DbSession, user: CurrentUser) -> Response:
    """Zamknięcie ogłoszenia przez autora (`is_active = false`, wiersz zostaje)."""
    await service.close_listing(db, user, listing_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/listings/{listing_id}/sold", response_model=ListingDetail)
async def mark_sold(listing_id: int, data: SoldIn, db: DbSession, user: CurrentUser) -> ListingDetail:
    """Sprzedaż (`sell`, z ceną) albo oddanie za darmo (`give`, cena 0): punkty `item_sold` i `item_bought`."""
    return await service.mark_sold(db, user, listing_id, data)


@router.post(
    "/listings/{listing_id}/faults", response_model=FaultOut, status_code=status.HTTP_201_CREATED
)
async def add_fault(
    listing_id: int, data: FaultCreate, db: DbSession, user: CurrentUser
) -> FaultOut:
    """Dodanie usterki wystawionego egzemplarza (tylko autor ogłoszenia)."""
    return await service.add_fault(db, user, listing_id, data)
