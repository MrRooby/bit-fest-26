"""Logika modułu `catalog`: odczyt i zapis komponentów, urządzeń i ich powiązań.

Odczyt zawsze z `deleted_at IS NULL`. Usuwanie jest miękkie (ustawienie `deleted_at`), żeby
paczki do pracy lokalnej (`sync`) widziały usunięcia. Każdy użytkownik może poprawiać każdy wpis.
"""

from decimal import Decimal
from statistics import median
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import Select, exists, false, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import (
    Component,
    Device,
    DeviceComponent,
    DeviceEan,
    DeviceTradeName,
    Listing,
    PriceStat,
    User,
)
from app.core.pagination import Page, PageParams
from app.core.points import award
from app.core.trust import TRUST_RANK_THRESHOLDS, TrustRank
from app.modules.catalog.categories import (
    ItemKind,
    build_category_tree,
    categories_for_group,
    is_other_group,
)
from app.modules.catalog.schemas import (
    CatalogCategoriesOut,
    ComponentCreate,
    ComponentDetail,
    ComponentDevice,
    ComponentOut,
    ComponentUpdate,
    DeviceComponentAdd,
    DeviceComponentOut,
    DeviceCreate,
    DeviceDetail,
    DeviceOut,
    DeviceUpdate,
    DocLink,
    EanAdd,
    EanOut,
    PriceOut,
    TradeNameAdd,
    TradeNameOut,
)

_PERIOD_ORDER = {"week": 0, "month": 1, "all": 2}
_STAT_PRIORITY = {"month": 0, "all": 1, "week": 2}
_LISTING_TYPE_PRIORITY: tuple[Literal["sell", "give", "trade", "seek"], ...] = ("sell", "give", "trade", "seek")
_DOC_FIELDS_COMPONENT = ("manufacturer_doc_url", "alldatasheet_url")
_DOC_FIELDS_DEVICE = ("manufacturer_doc_url",)


def _not_found(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie znaleziono: {what}.")


def _conflict(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, detail=detail)


def _min_trust_points(rank: TrustRank) -> int:
    return next(minimum for minimum, name in TRUST_RANK_THRESHOLDS if name == rank)


async def _page[T](db: AsyncSession, query: Select, paging: PageParams, convert: type[T]) -> Page[T]:
    total = await db.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
    rows = await db.scalars(query.limit(paging.limit).offset(paging.offset))
    items = [convert.model_validate(row) for row in rows]  # type: ignore[attr-defined]
    return Page[convert](items=items, total=total, limit=paging.limit, offset=paging.offset)  # type: ignore[valid-type]


async def _prices(db: AsyncSession, item_type: str, item_id: int) -> list[PriceOut]:
    """Gotowe mediany z `price_stats` (przelicza je moduł `prices`)."""
    rows = await db.scalars(
        select(PriceStat).where(PriceStat.item_type == item_type, PriceStat.item_id == item_id)
    )
    stats = sorted(rows, key=lambda row: _PERIOD_ORDER.get(row.period, 99))
    return [PriceOut.model_validate(row) for row in stats]


async def _attach_catalog_prices(
    db: AsyncSession,
    item_type: Literal["component", "device"],
    items: list[ComponentOut] | list[DeviceOut],
) -> None:
    """Dołącza do pozycji katalogu medianę ceny (`price_stats` lub aktywne `sell`), flagę `give` i typ aktywnej oferty."""
    if not items:
        return
    ids = [item.id for item in items]

    stat_rows = await db.scalars(
        select(PriceStat).where(
            PriceStat.item_type == item_type,
            PriceStat.item_id.in_(ids),
            PriceStat.median_price.is_not(None),
        )
    )
    best_stats: dict[int, tuple[int, Decimal]] = {}
    for row in stat_rows:
        if row.median_price is None:
            continue
        rank = _STAT_PRIORITY.get(row.period, 99)
        prev = best_stats.get(row.item_id)
        if prev is None or rank < prev[0]:
            best_stats[row.item_id] = (rank, row.median_price)

    fk_col = Listing.component_id if item_type == "component" else Listing.device_id
    listing_rows = await db.execute(
        select(fk_col, Listing.type, Listing.price).where(
            fk_col.in_(ids),
            Listing.is_active.is_(True),
        )
    )
    active_types: dict[int, set[str]] = {}
    free_ids: set[int] = set()
    sell_prices: dict[int, list[Decimal]] = {}
    for ref_id, ltype, price in listing_rows:
        if ref_id is None:
            continue
        active_types.setdefault(ref_id, set()).add(ltype)
        if ltype == "give":
            free_ids.add(ref_id)
        elif ltype == "sell" and price is not None and price > 0:
            sell_prices.setdefault(ref_id, []).append(price)

    for item in items:
        if item.id in best_stats:
            item.median_price = best_stats[item.id][1]
        elif item.id in sell_prices:
            item.median_price = Decimal(str(median(sell_prices[item.id]))).quantize(Decimal("0.01"))
        item.has_free_listing = item.id in free_ids
        types = active_types.get(item.id, set())
        item.active_listing_type = next((t for t in _LISTING_TYPE_PRIORITY if t in types), None)


def _doc_links(manufacturer_doc_url: str | None, alldatasheet_url: str | None = None) -> list[DocLink]:
    """Najpierw dokumentacja producenta, `alldatasheet` tylko jako zapas."""
    links: list[DocLink] = []
    if manufacturer_doc_url:
        links.append(DocLink(source="manufacturer", url=manufacturer_doc_url))
    if alldatasheet_url:
        links.append(DocLink(source="alldatasheet", url=alldatasheet_url))
    return links


def _newly_set_doc(obj: object, changes: dict, fields: tuple[str, ...]) -> bool:
    """Czy poprawka ustawia link do dokumentacji tam, gdzie wcześniej go nie było."""
    return any(changes.get(name) and not getattr(obj, name) for name in fields)


# --- komponenty ---


async def _get_component(db: AsyncSession, component_id: int) -> Component:
    component = await db.scalar(
        select(Component)
        .where(Component.id == component_id, Component.deleted_at.is_(None))
        .execution_options(populate_existing=True)
    )
    if component is None:
        raise _not_found(f"komponent {component_id}")
    return component


async def _group_condition(db: AsyncSession, kind: ItemKind, column, group_name: str):
    """Warunek SQL filtrujący po grupie ogólnej kategorii (z obsługą `Inne` dla null/pustych/nieznanych)."""
    raw = await (device_categories(db) if kind == "device" else component_categories(db))
    matched = categories_for_group(kind, group_name, raw)
    if is_other_group(group_name):
        if matched:
            return or_(column.is_(None), column == "", func.lower(column).in_([c.casefold() for c in matched]))
        return or_(column.is_(None), column == "")
    if not matched:
        return false()
    return func.lower(column).in_([c.casefold() for c in matched])


async def list_components(
    db: AsyncSession,
    paging: PageParams,
    q: str | None = None,
    category: str | None = None,
    group: str | None = None,
    min_rank: TrustRank | None = None,
) -> Page[ComponentOut]:
    query = select(Component).where(Component.deleted_at.is_(None))
    if q and q.strip():
        term = q.strip()
        query = query.where(
            or_(Component.part_number.contains(term, autoescape=True), Component.name.contains(term, autoescape=True))
        )
    if category and category.strip():
        query = query.where(Component.category == category.strip())
    if group and group.strip():
        query = query.where(await _group_condition(db, "component", Component.category, group))
    if min_rank is not None:
        query = query.where(Component.trust_points >= _min_trust_points(min_rank))
    page = await _page(db, query.order_by(Component.id), paging, ComponentOut)
    await _attach_catalog_prices(db, "component", page.items)
    return page


async def component_categories(db: AsyncSession) -> list[str]:
    """Kategorie komponentów w katalogu (bez usuniętych i pustych), alfabetycznie."""
    rows = await db.scalars(
        select(Component.category)
        .where(Component.deleted_at.is_(None), Component.category.is_not(None), Component.category != "")
        .distinct()
        .order_by(Component.category)
    )
    return list(rows)


async def device_categories(db: AsyncSession) -> list[str]:
    """Kategorie urządzeń w katalogu (bez usuniętych i pustych), alfabetycznie."""
    rows = await db.scalars(
        select(Device.category)
        .where(Device.deleted_at.is_(None), Device.category.is_not(None), Device.category != "")
        .distinct()
        .order_by(Device.category)
    )
    return list(rows)


async def catalog_categories(db: AsyncSession) -> CatalogCategoriesOut:
    """Dwupoziomowe grupy kategorii dla urządzeń i komponentów."""
    return CatalogCategoriesOut(
        devices=build_category_tree("device", await device_categories(db)),
        components=build_category_tree("component", await component_categories(db)),
    )


async def component_detail(db: AsyncSession, component_id: int) -> ComponentDetail:
    component = await _get_component(db, component_id)
    rows = await db.execute(
        select(Device, DeviceComponent.quantity)
        .join(DeviceComponent, DeviceComponent.device_id == Device.id)
        .where(
            DeviceComponent.component_id == component_id,
            DeviceComponent.deleted_at.is_(None),
            Device.deleted_at.is_(None),
        )
        .order_by(Device.manufacturer, Device.model)
    )
    devices = [
        ComponentDevice(
            id=device.id,
            manufacturer=device.manufacturer,
            model=device.model,
            category=device.category,
            trust_points=device.trust_points,
            quantity=quantity,
        )
        for device, quantity in rows
    ]
    detail = ComponentDetail(
        **ComponentOut.model_validate(component).model_dump(exclude={"trust_rank"}),
        docs=_doc_links(component.manufacturer_doc_url, component.alldatasheet_url),
        devices=devices,
        prices=await _prices(db, "component", component_id),
    )
    await _attach_catalog_prices(db, "component", [detail])
    return detail


async def create_component(db: AsyncSession, user: User, data: ComponentCreate) -> ComponentDetail:
    component = Component(**data.model_dump(), created_by=user.id)
    db.add(component)
    await db.flush()
    await award(db, user.id, "component_added", component.id)
    if data.manufacturer_doc_url or data.alldatasheet_url:
        await award(db, user.id, "doc_added", component.id)
    await db.commit()
    return await component_detail(db, component.id)


async def update_component(
    db: AsyncSession, user: User, component_id: int, data: ComponentUpdate
) -> ComponentDetail:
    component = await _get_component(db, component_id)
    changes = data.model_dump(exclude_unset=True)
    doc_added = _newly_set_doc(component, changes, _DOC_FIELDS_COMPONENT)
    for name, value in changes.items():
        setattr(component, name, value)
    if doc_added:
        await award(db, user.id, "doc_added", component.id)
    await db.commit()
    return await component_detail(db, component.id)


# --- urządzenia ---


async def _get_device(db: AsyncSession, device_id: int) -> Device:
    device = await db.scalar(
        select(Device)
        .where(Device.id == device_id, Device.deleted_at.is_(None))
        .execution_options(populate_existing=True)
    )
    if device is None:
        raise _not_found(f"urządzenie {device_id}")
    return device


async def _ensure_unique_model(
    db: AsyncSession, manufacturer: str, model: str, exclude_id: int | None = None
) -> None:
    """`UNIQUE (manufacturer, model)` obejmuje też miękko usunięte urządzenia."""
    query = select(Device.id).where(Device.manufacturer == manufacturer, Device.model == model)
    if exclude_id is not None:
        query = query.where(Device.id != exclude_id)
    if await db.scalar(query.limit(1)) is not None:
        raise _conflict(f"Urządzenie {manufacturer} {model} już istnieje.")


async def list_devices(
    db: AsyncSession,
    paging: PageParams,
    q: str | None = None,
    category: str | None = None,
    group: str | None = None,
) -> Page[DeviceOut]:
    query = select(Device).where(Device.deleted_at.is_(None))
    if q and q.strip():
        term = q.strip()
        by_trade_name = exists().where(
            DeviceTradeName.device_id == Device.id,
            DeviceTradeName.deleted_at.is_(None),
            DeviceTradeName.trade_name.contains(term, autoescape=True),
        )
        by_ean = exists().where(
            DeviceEan.device_id == Device.id,
            DeviceEan.deleted_at.is_(None),
            DeviceEan.ean == term,
        )
        query = query.where(
            or_(
                Device.manufacturer.contains(term, autoescape=True),
                Device.model.contains(term, autoescape=True),
                (Device.manufacturer + " " + Device.model).contains(term, autoescape=True),
                by_trade_name,
                by_ean,
            )
        )
    if category and category.strip():
        query = query.where(Device.category == category.strip())
    if group and group.strip():
        query = query.where(await _group_condition(db, "device", Device.category, group))
    page = await _page(db, query.order_by(Device.id), paging, DeviceOut)
    await _attach_catalog_prices(db, "device", page.items)
    return page


async def device_detail(db: AsyncSession, device_id: int) -> DeviceDetail:
    device = await _get_device(db, device_id)
    trade_names = await db.scalars(
        select(DeviceTradeName)
        .where(DeviceTradeName.device_id == device_id, DeviceTradeName.deleted_at.is_(None))
        .order_by(DeviceTradeName.trade_name)
    )
    eans = await db.scalars(
        select(DeviceEan)
        .where(DeviceEan.device_id == device_id, DeviceEan.deleted_at.is_(None))
        .order_by(DeviceEan.ean)
    )
    rows = await db.execute(
        select(Component, DeviceComponent.quantity)
        .join(DeviceComponent, DeviceComponent.component_id == Component.id)
        .where(
            DeviceComponent.device_id == device_id,
            DeviceComponent.deleted_at.is_(None),
            Component.deleted_at.is_(None),
        )
        .order_by(Component.part_number)
    )
    components = [
        DeviceComponentOut(
            id=component.id,
            part_number=component.part_number,
            name=component.name,
            manufacturer=component.manufacturer,
            category=component.category,
            trust_points=component.trust_points,
            quantity=quantity,
        )
        for component, quantity in rows
    ]
    detail = DeviceDetail(
        **DeviceOut.model_validate(device).model_dump(exclude={"trust_rank"}),
        docs=_doc_links(device.manufacturer_doc_url),
        trade_names=[TradeNameOut.model_validate(row) for row in trade_names],
        eans=[EanOut.model_validate(row) for row in eans],
        components=components,
        prices=await _prices(db, "device", device_id),
    )
    await _attach_catalog_prices(db, "device", [detail])
    return detail


async def _commit_or_conflict(db: AsyncSession, detail: str) -> None:
    """Commit; naruszenie unikalności (np. równoległy zapis) zamienia na 409."""
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise _conflict(detail) from exc


async def create_device(db: AsyncSession, user: User, data: DeviceCreate) -> DeviceDetail:
    await _ensure_unique_model(db, data.manufacturer, data.model)
    device = Device(**data.model_dump(), created_by=user.id)
    db.add(device)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise _conflict(f"Urządzenie {data.manufacturer} {data.model} już istnieje.") from exc
    await award(db, user.id, "device_added", device.id)
    if data.manufacturer_doc_url:
        await award(db, user.id, "doc_added", device.id)
    await _commit_or_conflict(db, f"Urządzenie {data.manufacturer} {data.model} już istnieje.")
    return await device_detail(db, device.id)


async def update_device(db: AsyncSession, user: User, device_id: int, data: DeviceUpdate) -> DeviceDetail:
    device = await _get_device(db, device_id)
    changes = data.model_dump(exclude_unset=True)
    manufacturer = changes.get("manufacturer", device.manufacturer)
    model = changes.get("model", device.model)
    if "manufacturer" in changes or "model" in changes:
        await _ensure_unique_model(db, manufacturer, model, exclude_id=device.id)
    doc_added = _newly_set_doc(device, changes, _DOC_FIELDS_DEVICE)
    for name, value in changes.items():
        setattr(device, name, value)
    if doc_added:
        await award(db, user.id, "doc_added", device.id)
    await _commit_or_conflict(db, f"Urządzenie {manufacturer} {model} już istnieje.")
    return await device_detail(db, device.id)


# --- zawartość urządzenia, nazwy handlowe, EAN ---


async def add_device_component(db: AsyncSession, device_id: int, data: DeviceComponentAdd) -> DeviceDetail:
    await _get_device(db, device_id)
    await _get_component(db, data.component_id)
    link = await db.get(DeviceComponent, (device_id, data.component_id))
    if link is not None and link.deleted_at is None:
        raise _conflict("Ten komponent jest już w zawartości urządzenia.")
    if link is None:
        db.add(DeviceComponent(device_id=device_id, component_id=data.component_id, quantity=data.quantity))
    else:
        # Wiersz miękko usunięty: przywracamy go (klucz główny nie pozwala na drugi).
        link.deleted_at = None
        link.quantity = data.quantity
    await _commit_or_conflict(db, "Ten komponent jest już w zawartości urządzenia.")
    return await device_detail(db, device_id)


async def remove_device_component(db: AsyncSession, device_id: int, component_id: int) -> DeviceDetail:
    await _get_device(db, device_id)
    link = await db.get(DeviceComponent, (device_id, component_id))
    if link is None or link.deleted_at is not None:
        raise _not_found(f"komponent {component_id} w urządzeniu {device_id}")
    link.deleted_at = func.now()
    await db.commit()
    return await device_detail(db, device_id)


async def add_trade_name(db: AsyncSession, device_id: int, data: TradeNameAdd) -> DeviceDetail:
    await _get_device(db, device_id)
    row = await db.scalar(
        select(DeviceTradeName).where(
            DeviceTradeName.device_id == device_id, DeviceTradeName.trade_name == data.trade_name
        )
    )
    if row is not None and row.deleted_at is None:
        raise _conflict(f"Urządzenie ma już nazwę handlową {data.trade_name!r}.")
    if row is None:
        db.add(DeviceTradeName(device_id=device_id, trade_name=data.trade_name))
    else:
        row.deleted_at = None
        row.trade_name = data.trade_name
    await _commit_or_conflict(db, f"Urządzenie ma już nazwę handlową {data.trade_name!r}.")
    return await device_detail(db, device_id)


async def remove_trade_name(db: AsyncSession, device_id: int, trade_name: str) -> DeviceDetail:
    await _get_device(db, device_id)
    row = await db.scalar(
        select(DeviceTradeName).where(
            DeviceTradeName.device_id == device_id,
            DeviceTradeName.trade_name == trade_name.strip(),
            DeviceTradeName.deleted_at.is_(None),
        )
    )
    if row is None:
        raise _not_found(f"nazwa handlowa {trade_name!r} urządzenia {device_id}")
    row.deleted_at = func.now()
    await db.commit()
    return await device_detail(db, device_id)


async def add_ean(db: AsyncSession, device_id: int, data: EanAdd) -> DeviceDetail:
    await _get_device(db, device_id)
    row = await db.scalar(select(DeviceEan).where(DeviceEan.device_id == device_id, DeviceEan.ean == data.ean))
    if row is not None and row.deleted_at is None:
        raise _conflict(f"Urządzenie ma już kod EAN {data.ean}.")
    if row is None:
        db.add(DeviceEan(device_id=device_id, ean=data.ean))
    else:
        row.deleted_at = None
    await _commit_or_conflict(db, f"Urządzenie ma już kod EAN {data.ean}.")
    return await device_detail(db, device_id)


async def remove_ean(db: AsyncSession, device_id: int, ean: str) -> DeviceDetail:
    await _get_device(db, device_id)
    row = await db.scalar(
        select(DeviceEan).where(
            DeviceEan.device_id == device_id, DeviceEan.ean == ean.strip(), DeviceEan.deleted_at.is_(None)
        )
    )
    if row is None:
        raise _not_found(f"kod EAN {ean} urządzenia {device_id}")
    row.deleted_at = func.now()
    await db.commit()
    return await device_detail(db, device_id)

