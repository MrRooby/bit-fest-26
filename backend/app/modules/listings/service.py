"""Logika modułu `listings`: lista, mapa, szczegóły, zapis, sprzedaż i usterki ogłoszeń."""

import math
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.models import Component, Device, Fault, Image, Listing, User
from app.core.pagination import Page, PageParams
from app.core.points import award, level_for
from app.core.trust import TRUST_RANK_THRESHOLDS, TrustRank, trust_rank
from app.modules.images.service import image_url
from app.modules.listings.schemas import (
    FaultCreate,
    FaultOut,
    ImageRef,
    ItemRef,
    ListingCreate,
    ListingDetail,
    ListingOut,
    ListingUpdate,
    NearbyCounts,
    NearbyListing,
    NearbyListings,
    SellerOut,
    SoldIn,
    check_listing_fields,
)
from app.modules.prices.service import get_medians

Seller = aliased(User, name="seller")
Buyer = aliased(User, name="buyer")


def _base_query() -> Select:
    return (
        select(
            Listing,
            Seller.username.label("seller_username"),
            Seller.points.label("seller_points"),
            Buyer.username.label("buyer_username"),
        )
        .join(Seller, Seller.id == Listing.user_id)
        .outerjoin(Buyer, Buyer.id == Listing.buyer_id)
        .execution_options(populate_existing=True)
    )


def _float(value: Decimal | None) -> float | None:
    return float(value) if value is not None else None


def _to_out(listing: Listing, seller_name: str, seller_points: int, buyer_name: str | None) -> dict:
    return {
        "id": listing.id,
        "type": listing.type,
        "title": listing.title,
        "description": listing.description,
        "component_id": listing.component_id,
        "device_id": listing.device_id,
        "price": _float(listing.price),
        "latitude": _float(listing.latitude),
        "longitude": _float(listing.longitude),
        "is_active": listing.is_active,
        "trust_points": listing.trust_points,
        "trust_rank": trust_rank(listing.trust_points),
        "sold_price": _float(listing.sold_price),
        "sold_at": listing.sold_at,
        "buyer_username": buyer_name,
        "seller": SellerOut(username=seller_name, level=level_for(seller_points)),
        "created_at": listing.created_at,
        "updated_at": listing.updated_at,
    }


async def _page(db: AsyncSession, stmt: Select, paging: PageParams) -> Page[ListingOut]:
    total = await db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery()))
    rows = await db.execute(
        stmt.order_by(Listing.created_at.desc(), Listing.id.desc())
        .limit(paging.limit)
        .offset(paging.offset)
    )
    items = [ListingOut(**_to_out(*row)) for row in rows]
    return Page[ListingOut](items=items, total=int(total or 0), limit=paging.limit, offset=paging.offset)


def _min_trust_points(rank: TrustRank) -> int:
    return next(minimum for minimum, name in TRUST_RANK_THRESHOLDS if name == rank)


# ---------------------------------------------------------------------------
# Odczyt
# ---------------------------------------------------------------------------


async def list_listings(
    db: AsyncSession,
    paging: PageParams,
    *,
    type_: str | None = None,
    component_id: int | None = None,
    device_id: int | None = None,
    active: bool | None = None,
    min_rank: TrustRank | None = None,
) -> Page[ListingOut]:
    stmt = _base_query()
    if type_ is not None:
        stmt = stmt.where(Listing.type == type_)
    if component_id is not None:
        stmt = stmt.where(Listing.component_id == component_id)
    if device_id is not None:
        stmt = stmt.where(Listing.device_id == device_id)
    if active is not None:
        stmt = stmt.where(Listing.is_active.is_(active))
    if min_rank is not None:
        stmt = stmt.where(Listing.trust_points >= _min_trust_points(min_rank))
    return await _page(db, stmt, paging)


async def map_listings(
    db: AsyncSession,
    paging: PageParams,
    *,
    min_lat: float,
    max_lat: float,
    min_lng: float,
    max_lng: float,
) -> Page[ListingOut]:
    if min_lat > max_lat or min_lng > max_lng:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Nieprawidłowy obszar mapy: wartość minimalna większa od maksymalnej.",
        )
    stmt = _base_query().where(
        Listing.is_active.is_(True),
        Listing.latitude.is_not(None),
        Listing.longitude.is_not(None),
        Listing.latitude.between(min_lat, max_lat),
        Listing.longitude.between(min_lng, max_lng),
    )
    return await _page(db, stmt, paging)


EARTH_RADIUS_KM = 6371.0


def distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Odległość po powierzchni Ziemi (wzór haversine)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(h)))


async def nearby_listings(
    db: AsyncSession,
    *,
    lat: float,
    lng: float,
    radius_km: float,
    component_id: int | None = None,
    device_id: int | None = None,
    limit: int = 5,
) -> NearbyListings:
    """Aktywne ogłoszenia w promieniu: najpierw prostokąt w SQL, potem dokładna odległość."""
    dlat = radius_km / 111.0
    dlng = radius_km / (111.0 * max(math.cos(math.radians(lat)), 0.01))
    stmt = _base_query().where(
        Listing.is_active.is_(True),
        Listing.latitude.between(lat - dlat, lat + dlat),
        Listing.longitude.between(lng - dlng, lng + dlng),
    )
    if component_id is not None:
        stmt = stmt.where(Listing.component_id == component_id)
    if device_id is not None:
        stmt = stmt.where(Listing.device_id == device_id)
    found: list[NearbyListing] = []
    for row in await db.execute(stmt):
        out = _to_out(*row)
        d = distance_km(lat, lng, out["latitude"], out["longitude"])
        if d <= radius_km:
            found.append(NearbyListing(**out, distance_km=round(d, 2)))
    found.sort(key=lambda x: (x.distance_km, x.id))
    counts = NearbyCounts()
    for item in found:
        setattr(counts, item.type, getattr(counts, item.type) + 1)
    return NearbyListings(radius_km=radius_km, total=len(found), counts=counts, nearest=found[:limit])


async def _get_listing(db: AsyncSession, listing_id: int, *, for_update: bool = False) -> Listing:
    stmt = select(Listing).where(Listing.id == listing_id)
    if for_update:
        stmt = stmt.with_for_update()
    listing = await db.scalar(stmt)
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma ogłoszenia o id {listing_id}.")
    return listing


async def _item_ref(db: AsyncSession, listing: Listing) -> ItemRef | None:
    if listing.component_id is not None:
        comp = await db.get(Component, listing.component_id)
        if comp is not None:
            return ItemRef(item_type="component", id=comp.id, name=f"{comp.part_number} – {comp.name}")
    if listing.device_id is not None:
        dev = await db.get(Device, listing.device_id)
        if dev is not None:
            return ItemRef(item_type="device", id=dev.id, name=f"{dev.manufacturer} {dev.model}")
    return None


async def get_listing_detail(db: AsyncSession, listing_id: int) -> ListingDetail:
    row = (await db.execute(_base_query().where(Listing.id == listing_id))).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma ogłoszenia o id {listing_id}.")
    listing = row[0]

    item = await _item_ref(db, listing)
    medians = await get_medians(db, item.item_type, item.id) if item is not None else None
    faults = await db.scalars(
        select(Fault).where(Fault.listing_id == listing.id).order_by(Fault.created_at, Fault.id)
    )
    images = await db.execute(
        select(Image.id, Image.mime_type, Image.source_url, Image.author, Image.license, Image.updated_at)
        .where(Image.item_type == "listing", Image.item_id == listing.id, Image.deleted_at.is_(None))
        .order_by(Image.id)
    )
    return ListingDetail(
        **_to_out(*row),
        item=item,
        medians=medians,
        faults=[_fault_out(f) for f in faults],
        images=[_image_ref(img) for img in images],
    )


def _image_ref(row) -> ImageRef:
    values = dict(row._mapping)
    updated_at = values.pop("updated_at")
    return ImageRef(**values, url=image_url(values["id"], updated_at))


def _fault_out(fault: Fault) -> FaultOut:
    return FaultOut(
        id=fault.id,
        listing_id=fault.listing_id,
        component_id=fault.component_id,
        description=fault.description,
        created_at=fault.created_at,
    )


# ---------------------------------------------------------------------------
# Zapis
# ---------------------------------------------------------------------------


async def _ensure_catalog_refs(
    db: AsyncSession, component_id: int | None, device_id: int | None
) -> None:
    """404, gdy wskazany komponent / urządzenie nie istnieje albo jest usunięty."""
    if component_id is not None:
        found = await db.scalar(
            select(Component.id).where(Component.id == component_id, Component.deleted_at.is_(None))
        )
        if found is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma komponentu o id {component_id}.")
    if device_id is not None:
        found = await db.scalar(
            select(Device.id).where(Device.id == device_id, Device.deleted_at.is_(None))
        )
        if found is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma urządzenia o id {device_id}.")


def _ensure_author(listing: Listing, user: User) -> None:
    if listing.user_id != user.id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, detail="Tylko autor może zmieniać swoje ogłoszenie."
        )


async def create_listing(db: AsyncSession, user: User, data: ListingCreate) -> ListingDetail:
    await _ensure_catalog_refs(db, data.component_id, data.device_id)
    listing = Listing(user_id=user.id, **data.model_dump())
    db.add(listing)
    await db.flush()
    await award(db, user.id, "listing_added", ref_id=listing.id)
    await db.commit()
    return await get_listing_detail(db, listing.id)


async def update_listing(
    db: AsyncSession, user: User, listing_id: int, data: ListingUpdate
) -> ListingDetail:
    listing = await _get_listing(db, listing_id, for_update=True)
    _ensure_author(listing, user)
    if listing.sold_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Sprzedanego ogłoszenia nie można edytować.")

    changes = data.model_dump(exclude_unset=True)
    for field in ("type", "title"):
        if field in changes and changes[field] is None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"Pole {field!r} nie może być puste."
            )
    final = {
        name: changes.get(name, getattr(listing, name))
        for name in ("type", "price", "component_id", "device_id", "latitude", "longitude")
    }
    try:
        check_listing_fields(
            final["type"], final["price"], final["component_id"], final["device_id"],
            final["latitude"], final["longitude"],
        )
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc
    await _ensure_catalog_refs(db, changes.get("component_id"), changes.get("device_id"))

    for name, value in changes.items():
        setattr(listing, name, value)
    await db.commit()
    db.expire_all()
    return await get_listing_detail(db, listing_id)


async def close_listing(db: AsyncSession, user: User, listing_id: int) -> None:
    listing = await _get_listing(db, listing_id, for_update=True)
    _ensure_author(listing, user)
    listing.is_active = False
    await db.commit()


async def mark_sold(db: AsyncSession, user: User, listing_id: int, data: SoldIn) -> ListingDetail:
    """Sprzedaż albo oddanie za darmo: zamyka ogłoszenie, punkty `item_sold` i `item_bought` w jednej transakcji."""
    listing = await _get_listing(db, listing_id, for_update=True)
    _ensure_author(listing, user)
    if listing.sold_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="To ogłoszenie jest już oznaczone jako sprzedane.")
    if listing.type == "sell":
        if data.sold_price is None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Podaj cenę sprzedaży (sold_price)."
            )
        sold_price = data.sold_price
    elif listing.type == "give":
        # Oddane za darmo wchodzi do median z ceną 0, więc zaniża wycenę przedmiotu.
        if data.sold_price not in (None, 0):
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Ogłoszenie typu 'give' zamyka się z ceną 0.",
            )
        sold_price = Decimal(0)
    else:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Jako sprzedane lub oddane można oznaczyć tylko ogłoszenie typu 'sell' albo 'give'.",
        )
    buyer = await db.scalar(select(User).where(User.username == data.buyer_username))
    if buyer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma użytkownika {data.buyer_username!r}.")
    if buyer.id == user.id:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Kupujący nie może być sprzedającym."
        )

    listing.sold_price = sold_price
    listing.buyer_id = buyer.id
    listing.sold_at = func.now()
    listing.is_active = False
    await award(db, user.id, "item_sold", ref_id=listing.id)
    await award(db, buyer.id, "item_bought", ref_id=listing.id)
    await db.commit()
    db.expire_all()
    return await get_listing_detail(db, listing_id)


async def add_fault(db: AsyncSession, user: User, listing_id: int, data: FaultCreate) -> FaultOut:
    listing = await _get_listing(db, listing_id)
    _ensure_author(listing, user)
    await _ensure_catalog_refs(db, data.component_id, None)
    fault = Fault(listing_id=listing.id, component_id=data.component_id, description=data.description)
    db.add(fault)
    await db.commit()
    await db.refresh(fault)
    return _fault_out(fault)
