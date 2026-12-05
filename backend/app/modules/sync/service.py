"""Logika modułu `sync`: zmiany w katalogu i instrukcjach od podanego znacznika czasu.

- Bez `since` zwracany jest cały aktualny stan (bez miękko usuniętych wierszy).
- Z `since` zwracane są wiersze z `updated_at >= since`, razem z miękko usuniętymi.
  Porównanie `>=` (a nie `>`), bo `DATETIME` ma dokładność do sekundy: zmiana w tej samej
  sekundzie co znacznik nie może przepaść. Klient może więc dostać wiersz drugi raz
  i po prostu go nadpisuje.
- Znacznik (`cursor`) to czas serwera bazy (`NOW()`) pobrany przed odczytem, w tej samej
  strefie co `updated_at` ustawiane przez MariaDB.
- Ogłoszenia nie wchodzą do paczek.
"""

import base64
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import (
    Component,
    Device,
    DeviceComponent,
    DeviceEan,
    DeviceTradeName,
    Image,
    Instruction,
    InstructionComponent,
)
from app.modules.sync.schemas import (
    CatalogSync,
    InstructionsSync,
    SyncComponent,
    SyncDevice,
    SyncDeviceComponent,
    SyncEan,
    SyncImage,
    SyncInstruction,
    SyncInstructionComponent,
    SyncTradeName,
)


def _changed(model, since: datetime | None, *order):  # noqa: ANN001, ANN202
    """Zapytanie o wiersze zmienione od `since` albo (bez `since`) o wszystkie nieusunięte."""
    query = select(model)
    if since is None:
        query = query.where(model.deleted_at.is_(None))
    else:
        query = query.where(model.updated_at >= since)
    return query.order_by(*order)


async def _rows(db: AsyncSession, model, since: datetime | None, schema, *order) -> list:  # noqa: ANN001
    result = await db.scalars(_changed(model, since, *order))
    return [schema.model_validate(row) for row in result]


async def _cursor(db: AsyncSession) -> datetime:
    return await db.scalar(select(func.now()))


def _image_row(image: Image) -> SyncImage:
    deleted = image.deleted_at is not None
    return SyncImage(
        id=image.id,
        item_type=image.item_type,
        item_id=image.item_id,
        mime_type=image.mime_type,
        data_base64=None if deleted else base64.b64encode(image.data).decode("ascii"),
        source_url=image.source_url,
        author=image.author,
        license=image.license,
        created_at=image.created_at,
        updated_at=image.updated_at,
        deleted_at=image.deleted_at,
    )


def _naive(since: datetime | None) -> datetime | None:
    """Znacznik jest czasem serwera bazy bez strefy; ewentualną strefę z zapytania pomijamy."""
    return since.replace(tzinfo=None) if since is not None and since.tzinfo else since


async def catalog_changes(db: AsyncSession, since: datetime | None, with_images: bool) -> CatalogSync:
    since = _naive(since)
    cursor = await _cursor(db)
    images = None
    if with_images:
        result = await db.scalars(
            _changed(Image, since, Image.id).where(Image.item_type.in_(("component", "device")))
        )
        images = [_image_row(image) for image in result]
    return CatalogSync(
        since=since,
        cursor=cursor,
        components=await _rows(db, Component, since, SyncComponent, Component.id),
        devices=await _rows(db, Device, since, SyncDevice, Device.id),
        device_trade_names=await _rows(db, DeviceTradeName, since, SyncTradeName, DeviceTradeName.id),
        device_eans=await _rows(db, DeviceEan, since, SyncEan, DeviceEan.id),
        device_components=await _rows(
            db, DeviceComponent, since, SyncDeviceComponent, DeviceComponent.device_id, DeviceComponent.component_id
        ),
        images=images,
    )


async def instruction_changes(db: AsyncSession, since: datetime | None) -> InstructionsSync:
    since = _naive(since)
    cursor = await _cursor(db)
    return InstructionsSync(
        since=since,
        cursor=cursor,
        instructions=await _rows(db, Instruction, since, SyncInstruction, Instruction.id),
        instruction_components=await _rows(
            db,
            InstructionComponent,
            since,
            SyncInstructionComponent,
            InstructionComponent.instruction_id,
            InstructionComponent.component_id,
        ),
    )
