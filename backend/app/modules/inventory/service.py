"""Logika modułu `inventory`: zapas użytkownika, usterki egzemplarzy, co mogę zbudować."""

from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import and_, delete, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import Component, Device, Fault, InventoryItem, Listing, User
from app.core.pagination import Page, PageParams
from app.modules.catalog.service import _group_condition
from app.modules.inventory.schemas import (
    BuildableInstruction,
    ComponentRef,
    DeviceRef,
    FaultCreate,
    FaultOut,
    InventoryItemCreate,
    InventoryItemOut,
    InventoryItemUpdate,
)
from app.modules.inventory.stock import REQUIREMENTS_CTE, USER_STOCK_CTE
from app.modules.users.service import SYSTEM_USERNAME


def _fault_out(fault: Fault) -> FaultOut:
    return FaultOut(
        id=fault.id,
        inventory_item_id=fault.inventory_item_id,
        listing_id=fault.listing_id,
        component_id=fault.component_id,
        description=fault.description,
        created_at=fault.created_at,
    )


async def _items_out(db: AsyncSession, items: list[InventoryItem]) -> list[InventoryItemOut]:
    """Dokłada do pozycji dane komponentu/urządzenia i usterki (bez zapytań w pętli)."""
    component_ids = {i.component_id for i in items if i.component_id is not None}
    device_ids = {i.device_id for i in items if i.device_id is not None}
    item_ids = [i.id for i in items]

    components: dict[int, Component] = {}
    if component_ids:
        rows = await db.scalars(select(Component).where(Component.id.in_(component_ids)))
        components = {c.id: c for c in rows}
    devices: dict[int, Device] = {}
    if device_ids:
        rows = await db.scalars(select(Device).where(Device.id.in_(device_ids)))
        devices = {d.id: d for d in rows}
    faults: dict[int, list[FaultOut]] = {i: [] for i in item_ids}
    if item_ids:
        rows = await db.scalars(
            select(Fault).where(Fault.inventory_item_id.in_(item_ids)).order_by(Fault.id)
        )
        for fault in rows:
            faults[fault.inventory_item_id].append(_fault_out(fault))

    result = []
    for item in items:
        component = components.get(item.component_id) if item.component_id else None
        device = devices.get(item.device_id) if item.device_id else None
        result.append(
            InventoryItemOut(
                id=item.id,
                component=ComponentRef(id=component.id, part_number=component.part_number, name=component.name)
                if component
                else None,
                device=DeviceRef(id=device.id, manufacturer=device.manufacturer, model=device.model)
                if device
                else None,
                quantity=item.quantity,
                is_public=item.is_public,
                faults=faults[item.id],
                created_at=item.created_at,
                updated_at=item.updated_at,
            )
        )
    return result


async def _list_items(
    db: AsyncSession,
    user_id: int,
    paging: PageParams,
    *,
    public_only: bool,
    kind: Literal["device", "component"] | None = None,
    category: str | None = None,
    group: str | None = None,
    q: str | None = None,
) -> Page[InventoryItemOut]:
    conditions = [InventoryItem.user_id == user_id]
    if public_only:
        conditions.append(InventoryItem.is_public.is_(True))

    term = q.strip() if q else ""
    cat = category.strip() if category else ""
    grp = group.strip() if group else ""
    has_filters = bool(kind or term or cat or grp)

    if not has_filters:
        total = await db.scalar(select(func.count()).select_from(InventoryItem).where(*conditions))
        items = list(
            await db.scalars(
                select(InventoryItem)
                .where(*conditions)
                .order_by(InventoryItem.created_at.desc(), InventoryItem.id.desc())
                .limit(paging.limit)
                .offset(paging.offset)
            )
        )
        return Page(items=await _items_out(db, items), total=total or 0, limit=paging.limit, offset=paging.offset)

    if kind == "device":
        conditions.append(InventoryItem.device_id.is_not(None))
    elif kind == "component":
        conditions.append(InventoryItem.component_id.is_not(None))

    if term:
        conditions.append(
            or_(
                Component.part_number.contains(term, autoescape=True),
                Component.name.contains(term, autoescape=True),
                Component.manufacturer.contains(term, autoescape=True),
                Device.manufacturer.contains(term, autoescape=True),
                Device.model.contains(term, autoescape=True),
                (Device.manufacturer + " " + Device.model).contains(term, autoescape=True),
            )
        )

    if cat:
        if kind == "device":
            conditions.append(Device.category == cat)
        elif kind == "component":
            conditions.append(Component.category == cat)
        else:
            conditions.append(or_(Device.category == cat, Component.category == cat))

    if grp:
        if kind == "device":
            conditions.append(and_(InventoryItem.device_id.is_not(None), await _group_condition(db, "device", Device.category, grp)))
        elif kind == "component":
            conditions.append(
                and_(InventoryItem.component_id.is_not(None), await _group_condition(db, "component", Component.category, grp))
            )
        else:
            dev_cond = await _group_condition(db, "device", Device.category, grp)
            comp_cond = await _group_condition(db, "component", Component.category, grp)
            conditions.append(
                or_(
                    and_(InventoryItem.device_id.is_not(None), dev_cond),
                    and_(InventoryItem.component_id.is_not(None), comp_cond),
                )
            )

    query = (
        select(InventoryItem)
        .outerjoin(Component, InventoryItem.component_id == Component.id)
        .outerjoin(Device, InventoryItem.device_id == Device.id)
        .where(*conditions)
    )
    total = await db.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
    items = list(
        await db.scalars(
            query.order_by(InventoryItem.created_at.desc(), InventoryItem.id.desc())
            .limit(paging.limit)
            .offset(paging.offset)
        )
    )
    return Page(items=await _items_out(db, items), total=total, limit=paging.limit, offset=paging.offset)


async def list_my_inventory(
    db: AsyncSession,
    user: User,
    paging: PageParams,
    *,
    kind: Literal["device", "component"] | None = None,
    category: str | None = None,
    group: str | None = None,
    q: str | None = None,
) -> Page[InventoryItemOut]:
    return await _list_items(
        db,
        user.id,
        paging,
        public_only=False,
        kind=kind,
        category=category,
        group=group,
        q=q,
    )


async def list_public_inventory(db: AsyncSession, username: str, paging: PageParams) -> Page[InventoryItemOut]:
    """Publiczny zapas innej osoby: tylko pozycje z `is_public = TRUE`."""
    owner = await db.scalar(select(User).where(User.username == username))
    # Konto `system` jest ukryte jak w module users.
    if owner is None or owner.username == SYSTEM_USERNAME:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma użytkownika {username!r}.")
    return await _list_items(db, owner.id, paging, public_only=True)


async def _require_component(db: AsyncSession, component_id: int) -> None:
    found = await db.scalar(
        select(Component.id).where(Component.id == component_id, Component.deleted_at.is_(None))
    )
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma komponentu o id {component_id}.")


async def _require_device(db: AsyncSession, device_id: int) -> None:
    found = await db.scalar(select(Device.id).where(Device.id == device_id, Device.deleted_at.is_(None)))
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma urządzenia o id {device_id}.")


async def _own_item(db: AsyncSession, user: User, item_id: int) -> InventoryItem:
    item = await db.get(InventoryItem, item_id)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Nie ma takiej pozycji w zapasie.")
    if item.user_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="To nie jest Twoja pozycja w zapasie.")
    return item


async def _item_out(db: AsyncSession, item: InventoryItem) -> InventoryItemOut:
    """Odczytuje pozycję po zapisie (wartości ustawione przez bazę, np. `updated_at`)."""
    await db.refresh(item)
    return (await _items_out(db, [item]))[0]


async def create_item(db: AsyncSession, user: User, data: InventoryItemCreate) -> InventoryItemOut:
    if (data.component_id is None) == (data.device_id is None):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Podaj dokładnie jedno z pól: component_id albo device_id.",
        )
    if data.component_id is not None:
        await _require_component(db, data.component_id)
    else:
        await _require_device(db, data.device_id)
    item = InventoryItem(
        user_id=user.id,
        component_id=data.component_id,
        device_id=data.device_id,
        quantity=data.quantity,
        is_public=data.is_public,
    )
    db.add(item)
    await db.commit()
    return await _item_out(db, item)


async def update_item(
    db: AsyncSession, user: User, item_id: int, data: InventoryItemUpdate
) -> InventoryItemOut:
    item = await _own_item(db, user, item_id)
    if data.quantity is not None:
        item.quantity = data.quantity
    if data.is_public is not None:
        item.is_public = data.is_public
    await db.commit()
    return await _item_out(db, item)


async def delete_item(db: AsyncSession, user: User, item_id: int) -> None:
    """Usuwa pozycję z zapasu; usterki znikają razem z nią (ON DELETE CASCADE)."""
    item = await _own_item(db, user, item_id)
    await db.delete(item)
    await db.commit()


async def add_fault(db: AsyncSession, user: User, item_id: int, data: FaultCreate) -> FaultOut:
    item = await _own_item(db, user, item_id)
    if data.component_id is not None:
        await _require_component(db, data.component_id)
    fault = Fault(inventory_item_id=item.id, component_id=data.component_id, description=data.description)
    db.add(fault)
    await db.commit()
    await db.refresh(fault)
    return _fault_out(fault)


async def delete_fault(db: AsyncSession, user: User, fault_id: int) -> None:
    """Usuwa usterkę z zapasu albo z ogłoszenia; może to zrobić tylko właściciel egzemplarza."""
    fault = await db.get(Fault, fault_id)
    if fault is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Nie ma takiej usterki.")
    if fault.inventory_item_id is not None:
        owner_id = await db.scalar(
            select(InventoryItem.user_id).where(InventoryItem.id == fault.inventory_item_id)
        )
    else:
        owner_id = await db.scalar(select(Listing.user_id).where(Listing.id == fault.listing_id))
    if owner_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Możesz usuwać tylko usterki swoich egzemplarzy.")
    await db.execute(delete(Fault).where(Fault.id == fault_id))
    await db.commit()


# Udział posiadanych komponentów w każdej instrukcji. Komponent liczy się jako posiadany,
# gdy zapas pokrywa całą wymaganą ilość.
_BUILDABLE_SQL = f"""
WITH {USER_STOCK_CTE}, {REQUIREMENTS_CTE},
scored AS (
    SELECT r.instruction_id,
           COUNT(*) AS required_count,
           SUM(CASE WHEN COALESCE(s.qty, 0) >= r.quantity THEN 1 ELSE 0 END) AS owned_count
    FROM requirements r
    LEFT JOIN user_stock s ON s.component_id = r.component_id
    GROUP BY r.instruction_id
)
"""


async def buildable(db: AsyncSession, user: User, paging: PageParams) -> Page[BuildableInstruction]:
    """Instrukcje, do których mam co najmniej jeden komponent, od najwyższego udziału posiadanych."""
    params = {"uid": user.id, "limit": paging.limit, "offset": paging.offset}
    total = await db.scalar(
        text(_BUILDABLE_SQL + "SELECT COUNT(*) FROM scored WHERE owned_count > 0"), params
    )
    rows = await db.execute(
        text(
            _BUILDABLE_SQL
            + """
            SELECT i.id, i.title, sc.required_count, sc.owned_count
            FROM scored sc
            JOIN instructions i ON i.id = sc.instruction_id
            WHERE sc.owned_count > 0
            ORDER BY sc.owned_count / sc.required_count DESC, sc.owned_count DESC, i.title, i.id
            LIMIT :limit OFFSET :offset
            """
        ),
        params,
    )
    items = [
        BuildableInstruction(
            instruction_id=r.id,
            title=r.title,
            required_count=int(r.required_count),
            owned_count=int(r.owned_count),
            percent=round(100 * int(r.owned_count) / int(r.required_count)),
        )
        for r in rows
    ]
    return Page(items=items, total=int(total or 0), limit=paging.limit, offset=paging.offset)
