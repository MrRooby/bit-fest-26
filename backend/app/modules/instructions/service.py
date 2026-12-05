"""Logika modułu `instructions`: instrukcje, wymagane komponenty i braki względem zapasu."""

from fastapi import HTTPException, status
from sqlalchemy import bindparam, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import Component, Image, Instruction, InstructionComponent, User
from app.core.pagination import Page, PageParams
from app.core.points import award
from app.modules.instructions.schemas import (
    AuthorRef,
    DeviceRefOut,
    HolderOut,
    ImageRef,
    InstructionCreate,
    InstructionOut,
    InstructionSummary,
    InstructionUpdate,
    ListingRefOut,
    MissingComponentOut,
    MissingOut,
    RequiredComponentIn,
    RequiredComponentOut,
)
from app.modules.inventory.stock import public_holders, user_stock

# Aktywne wymagania: wpis nieusunięty i komponent nieusunięty z katalogu.
_ACTIVE_REQUIREMENT = (
    InstructionComponent.deleted_at.is_(None),
    Component.deleted_at.is_(None),
)


async def _get_instruction(db: AsyncSession, instruction_id: int) -> Instruction:
    instruction = await db.scalar(
        select(Instruction).where(Instruction.id == instruction_id, Instruction.deleted_at.is_(None))
    )
    if instruction is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Nie ma takiej instrukcji.")
    return instruction


async def _own_instruction(db: AsyncSession, user: User, instruction_id: int) -> Instruction:
    instruction = await _get_instruction(db, instruction_id)
    if instruction.author_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Tylko autor może zmieniać tę instrukcję.")
    return instruction


async def _required_components(db: AsyncSession, instruction_id: int) -> list[RequiredComponentOut]:
    rows = await db.execute(
        select(Component.id, Component.part_number, Component.name, InstructionComponent.quantity)
        .join(InstructionComponent, InstructionComponent.component_id == Component.id)
        .where(InstructionComponent.instruction_id == instruction_id, *_ACTIVE_REQUIREMENT)
        .order_by(Component.part_number, Component.id)
    )
    return [
        RequiredComponentOut(component_id=r.id, part_number=r.part_number, name=r.name, quantity=r.quantity)
        for r in rows
    ]


async def _instruction_out(db: AsyncSession, instruction: Instruction) -> InstructionOut:
    author = await db.get(User, instruction.author_id)
    images = await db.scalars(
        select(Image)
        .where(Image.item_type == "instruction", Image.item_id == instruction.id, Image.deleted_at.is_(None))
        .order_by(Image.id)
    )
    return InstructionOut(
        id=instruction.id,
        title=instruction.title,
        content=instruction.content,
        author=AuthorRef(id=author.id, username=author.username),
        components=await _required_components(db, instruction.id),
        images=[
            ImageRef(
                id=img.id,
                mime_type=img.mime_type,
                author=img.author,
                license=img.license,
                source_url=img.source_url,
            )
            for img in images
        ],
        created_at=instruction.created_at,
        updated_at=instruction.updated_at,
    )


async def list_instructions(
    db: AsyncSession, paging: PageParams, q: str | None, component_id: int | None
) -> Page[InstructionSummary]:
    """Lista instrukcji z wyszukiwaniem po tytule i filtrem po wymaganym komponencie."""
    conditions = [Instruction.deleted_at.is_(None)]
    if q and q.strip():
        conditions.append(Instruction.title.contains(q.strip(), autoescape=True))
    if component_id is not None:
        conditions.append(
            select(InstructionComponent.instruction_id)
            .join(Component, Component.id == InstructionComponent.component_id)
            .where(
                InstructionComponent.instruction_id == Instruction.id,
                InstructionComponent.component_id == component_id,
                *_ACTIVE_REQUIREMENT,
            )
            .exists()
        )

    component_count = (
        select(func.count())
        .select_from(InstructionComponent)
        .join(Component, Component.id == InstructionComponent.component_id)
        .where(InstructionComponent.instruction_id == Instruction.id, *_ACTIVE_REQUIREMENT)
        .correlate(Instruction)
        .scalar_subquery()
    )
    total = await db.scalar(select(func.count()).select_from(Instruction).where(*conditions))
    rows = await db.execute(
        select(Instruction, User.username, component_count.label("component_count"))
        .join(User, User.id == Instruction.author_id)
        .where(*conditions)
        .order_by(Instruction.created_at.desc(), Instruction.id.desc())
        .limit(paging.limit)
        .offset(paging.offset)
    )
    items = [
        InstructionSummary(
            id=instr.id,
            title=instr.title,
            author=AuthorRef(id=instr.author_id, username=username),
            component_count=count,
            created_at=instr.created_at,
            updated_at=instr.updated_at,
        )
        for instr, username, count in rows
    ]
    return Page(items=items, total=total or 0, limit=paging.limit, offset=paging.offset)


async def get_instruction(db: AsyncSession, instruction_id: int) -> InstructionOut:
    return await _instruction_out(db, await _get_instruction(db, instruction_id))


async def _check_components_exist(db: AsyncSession, components: list[RequiredComponentIn]) -> None:
    ids = {c.component_id for c in components}
    if not ids:
        return
    found = set(
        await db.scalars(select(Component.id).where(Component.id.in_(ids), Component.deleted_at.is_(None)))
    )
    missing = sorted(ids - found)
    if missing:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            detail=f"Nie ma komponentów o id: {', '.join(map(str, missing))}.",
        )


async def _set_components(db: AsyncSession, instruction_id: int, components: list[RequiredComponentIn]) -> None:
    """Zastępuje listę wymaganych komponentów; usunięte wpisy dostają `deleted_at` (dla paczek)."""
    existing = {
        row.component_id: row
        for row in await db.scalars(
            select(InstructionComponent).where(InstructionComponent.instruction_id == instruction_id)
        )
    }
    wanted = {c.component_id: c.quantity for c in components}
    for component_id, quantity in wanted.items():
        row = existing.get(component_id)
        if row is None:
            db.add(InstructionComponent(instruction_id=instruction_id, component_id=component_id, quantity=quantity))
        else:
            row.quantity = quantity
            row.deleted_at = None
    for component_id, row in existing.items():
        if component_id not in wanted and row.deleted_at is None:
            row.deleted_at = func.now()


async def create_instruction(db: AsyncSession, user: User, data: InstructionCreate) -> InstructionOut:
    await _check_components_exist(db, data.components)
    instruction = Instruction(title=data.title, content=data.content, author_id=user.id)
    db.add(instruction)
    await db.flush()
    await _set_components(db, instruction.id, data.components)
    await award(db, user.id, "instruction_added", ref_id=instruction.id)
    await db.commit()
    await db.refresh(instruction)
    return await _instruction_out(db, instruction)


async def update_instruction(
    db: AsyncSession, user: User, instruction_id: int, data: InstructionUpdate
) -> InstructionOut:
    instruction = await _own_instruction(db, user, instruction_id)
    if data.title is not None:
        instruction.title = data.title
    if data.content is not None:
        instruction.content = data.content
    if data.components is not None:
        await _check_components_exist(db, data.components)
        await _set_components(db, instruction.id, data.components)
        # Zmiana samych komponentów też odświeża znacznik instrukcji.
        instruction.updated_at = func.now()
    await db.commit()
    await db.refresh(instruction)
    return await _instruction_out(db, instruction)


async def delete_instruction(db: AsyncSession, user: User, instruction_id: int) -> None:
    """Miękkie usunięcie instrukcji razem z jej wpisami komponentów (widoczne w paczkach)."""
    instruction = await _own_instruction(db, user, instruction_id)
    instruction.deleted_at = func.now()
    for row in await db.scalars(
        select(InstructionComponent).where(
            InstructionComponent.instruction_id == instruction.id, InstructionComponent.deleted_at.is_(None)
        )
    ):
        row.deleted_at = func.now()
    await db.commit()


# Aktywne ogłoszenia give/sell/trade innych osób: z samym komponentem albo z urządzeniem,
# w którym ten komponent jest (wg `device_components`).
_LISTINGS_SQL = text(
    """
    SELECT x.target_id, l.id, l.type, l.title, u.username, l.price, l.component_id,
           d.id AS device_id, d.manufacturer AS device_manufacturer, d.model AS device_model,
           l.latitude, l.longitude
    FROM (
        SELECT l.id AS listing_id, l.component_id AS target_id
        FROM listings l
        WHERE l.component_id IN :ids
        UNION ALL
        SELECT l.id, dc.component_id
        FROM listings l
        JOIN devices dv ON dv.id = l.device_id AND dv.deleted_at IS NULL
        JOIN device_components dc ON dc.device_id = l.device_id AND dc.deleted_at IS NULL
        WHERE dc.component_id IN :ids
    ) x
    JOIN listings l ON l.id = x.listing_id
    JOIN users u ON u.id = l.user_id
    LEFT JOIN devices d ON d.id = l.device_id
    WHERE l.is_active = TRUE AND l.sold_at IS NULL
      AND l.type IN ('give', 'sell', 'trade')
      AND l.user_id <> :uid
    ORDER BY x.target_id, l.created_at DESC, l.id DESC
    """
).bindparams(bindparam("ids", expanding=True))


async def missing_for_user(db: AsyncSession, user: User, instruction_id: int) -> MissingOut:
    """Czego użytkownikowi brakuje do instrukcji i kto może to mieć."""
    instruction = await _get_instruction(db, instruction_id)
    required = await _required_components(db, instruction.id)
    stock = await user_stock(db, user.id, [r.component_id for r in required])

    lacking = [r for r in required if stock.get(r.component_id, 0) < r.quantity]
    lacking_ids = [r.component_id for r in lacking]

    holders: dict[int, list[HolderOut]] = {i: [] for i in lacking_ids}
    for h in await public_holders(db, user.id, lacking_ids):
        device = (
            DeviceRefOut(id=h.device_id, manufacturer=h.device_manufacturer, model=h.device_model)
            if h.device_id is not None
            else None
        )
        holders[h.component_id].append(HolderOut(username=h.username, quantity=h.quantity, device=device))

    listings: dict[int, list[ListingRefOut]] = {i: [] for i in lacking_ids}
    if lacking_ids:
        for r in await db.execute(_LISTINGS_SQL, {"ids": lacking_ids, "uid": user.id}):
            device = (
                DeviceRefOut(id=r.device_id, manufacturer=r.device_manufacturer, model=r.device_model)
                if r.device_id is not None
                else None
            )
            listings[int(r.target_id)].append(
                ListingRefOut(
                    id=r.id,
                    type=r.type,
                    title=r.title,
                    username=r.username,
                    price=r.price,
                    component_id=r.component_id,
                    device=device,
                    latitude=r.latitude,
                    longitude=r.longitude,
                )
            )

    return MissingOut(
        instruction_id=instruction.id,
        title=instruction.title,
        required_count=len(required),
        owned_count=len(required) - len(lacking),
        missing=[
            MissingComponentOut(
                component_id=r.component_id,
                part_number=r.part_number,
                name=r.name,
                required=r.quantity,
                owned=stock.get(r.component_id, 0),
                missing=r.quantity - stock.get(r.component_id, 0),
                holders=holders[r.component_id],
                listings=listings[r.component_id],
            )
            for r in lacking
        ],
    )
