"""Logika modułu `images`: walidacja i kompresja uploadu, serwowanie i lista zdjęć.

Do bazy trafia zawsze JPEG bez EXIF (`image_utils.prepare_image_bytes` z modułu identyfikacji):
orientacja z EXIF jest nanoszona na piksele, dłuższy bok skalowany do `image_max_px`,
przezroczystość spłaszczana na białe tło. Jakość jest obniżana, aż plik zmieści się
w `image_max_stored_mb`.
"""

from datetime import UTC, datetime

from fastapi import HTTPException, UploadFile, status
from PIL import Image as PILImage
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.models import Component, Device, Image, Instruction, Listing, User
from app.core.pagination import Page, PageParams
from app.modules.identification.image_utils import (
    ImageTooLargeError,
    ImageValidationError,
    prepare_image_bytes,
)
from app.modules.images.schemas import ImageItemType, ImageMeta

STORED_MIME_TYPE = "image/jpeg"
# Kolejne jakości JPEG próbowane, gdy plik przekracza limit zapisu.
_JPEG_QUALITIES = (85, 75, 65, 50, 35)
_READ_CHUNK = 1024 * 1024

_ITEM_MODELS = {"component": Component, "device": Device, "listing": Listing, "instruction": Instruction, "user": User}
_ITEM_LABELS = {
    "component": "komponentu",
    "device": "urządzenia",
    "listing": "ogłoszenia",
    "instruction": "instrukcji",
    "user": "użytkownika",
}


async def _ensure_item_exists(db: AsyncSession, item_type: str, item_id: int) -> None:
    model = _ITEM_MODELS[item_type]
    query = select(model.id).where(model.id == item_id)
    if hasattr(model, "deleted_at"):
        query = query.where(model.deleted_at.is_(None))
    if await db.scalar(query) is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, detail=f"Nie ma {_ITEM_LABELS[item_type]} o id {item_id}."
        )


async def _read_limited(file: UploadFile, max_bytes: int) -> bytes:
    """Czyta upload porcjami i przerywa po przekroczeniu limitu (413)."""
    chunks: list[bytes] = []
    size = 0
    while chunk := await file.read(_READ_CHUNK):
        size += len(chunk)
        if size > max_bytes:
            raise HTTPException(
                status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"Zdjęcie jest za duże (limit {get_settings().image_max_upload_mb} MB).",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _compress(raw: bytes) -> bytes:
    """Waliduje, usuwa EXIF, skaluje i kompresuje do limitu zapisu (wywoływane w wątku)."""
    settings = get_settings()
    max_stored = settings.image_max_stored_mb * 1024 * 1024
    for quality in _JPEG_QUALITIES:
        data = prepare_image_bytes(
            raw,
            max_size_mb=settings.image_max_upload_mb,
            max_dimension_px=settings.image_max_px,
            jpeg_quality=quality,
        )
        if len(data) <= max_stored:
            return data
    raise ImageTooLargeError("Nie udało się skompresować zdjęcia do limitu zapisu.")


async def upload_image(
    db: AsyncSession, user: User, item_type: ImageItemType, item_id: int, file: UploadFile
) -> ImageMeta:
    await _ensure_item_exists(db, item_type, item_id)
    if item_type == "user" and item_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Zdjęcie profilowe można wgrać tylko na swoje konto.")
    raw = await _read_limited(file, get_settings().image_max_upload_mb * 1024 * 1024)
    try:
        data = await run_in_threadpool(_compress, raw)
    except (ImageTooLargeError, PILImage.DecompressionBombError) as exc:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail="Zdjęcie jest za duże.") from exc
    except ImageValidationError as exc:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Plik nie jest obsługiwanym zdjęciem (JPEG, PNG, WEBP).",
        ) from exc

    image = Image(
        item_type=item_type,
        item_id=item_id,
        data=data,
        mime_type=STORED_MIME_TYPE,
        uploaded_by=user.id,
    )
    db.add(image)
    await db.commit()
    return await get_meta(db, image.id)


async def avatar_urls(db: AsyncSession, user_ids: list[int]) -> dict[int, str]:
    """Adres aktualnego zdjęcia profilowego (najnowszego `user`) dla każdego z podanych użytkowników."""
    if not user_ids:
        return {}
    latest = (
        select(Image.item_id, func.max(Image.id).label("image_id"))
        .where(Image.item_type == "user", Image.item_id.in_(user_ids), Image.deleted_at.is_(None))
        .group_by(Image.item_id)
        .subquery()
    )
    rows = await db.execute(select(latest.c.item_id, Image.id, Image.updated_at).join(Image, Image.id == latest.c.image_id))
    return {int(uid): image_url(iid, updated) for uid, iid, updated in rows}


def image_url(image_id: int, updated_at: datetime) -> str:
    """Adres pliku z wersją: po resecie bazy to samo id dostaje inny adres, więc cache klienta go nie pomyli."""
    return f"/api/images/{image_id}?v={int(updated_at.timestamp())}"


def _meta_query():
    return select(
        Image.id,
        Image.item_type,
        Image.item_id,
        Image.mime_type,
        func.length(Image.data).label("size_bytes"),
        Image.author,
        Image.license,
        Image.source_url,
        User.username.label("uploaded_by"),
        Image.created_at,
        Image.updated_at,
    ).join(User, User.id == Image.uploaded_by).where(Image.deleted_at.is_(None))


def _meta(row) -> ImageMeta:
    values = dict(row._mapping)
    updated_at = values.pop("updated_at")
    return ImageMeta(**values, url=image_url(values["id"], updated_at))


async def get_meta(db: AsyncSession, image_id: int) -> ImageMeta:
    row = (await db.execute(_meta_query().where(Image.id == image_id))).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma zdjęcia o id {image_id}.")
    return _meta(row)


async def list_images(
    db: AsyncSession, item_type: ImageItemType, item_id: int, page: PageParams
) -> Page[ImageMeta]:
    where = (Image.item_type == item_type, Image.item_id == item_id, Image.deleted_at.is_(None))
    total = await db.scalar(select(func.count()).select_from(Image).where(*where))
    rows = await db.execute(
        _meta_query()
        .where(*where)
        .order_by(Image.created_at, Image.id)
        .limit(page.limit)
        .offset(page.offset)
    )
    return Page(items=[_meta(r) for r in rows], total=total or 0, limit=page.limit, offset=page.offset)


async def get_version(db: AsyncSession, image_id: int) -> datetime:
    """Czas ostatniej zmiany aktywnego zdjęcia (bez danych binarnych), do ETag i wersji adresu."""
    updated_at = await db.scalar(
        select(Image.updated_at).where(Image.id == image_id, Image.deleted_at.is_(None))
    )
    if updated_at is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma zdjęcia o id {image_id}.")
    return updated_at


async def get_file(db: AsyncSession, image_id: int) -> tuple[bytes, str, datetime]:
    """Zwraca (dane, typ MIME, czas ostatniej zmiany) aktywnego zdjęcia."""
    row = (
        await db.execute(
            select(Image.data, Image.mime_type, Image.updated_at).where(
                Image.id == image_id, Image.deleted_at.is_(None)
            )
        )
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma zdjęcia o id {image_id}.")
    return row.data, row.mime_type, row.updated_at


async def delete_image(db: AsyncSession, user: User, image_id: int) -> None:
    """Miękkie usunięcie (`deleted_at`), żeby zmiana trafiła do paczek synchronizacji."""
    image = await db.scalar(
        select(Image).where(Image.id == image_id, Image.deleted_at.is_(None))
    )
    if image is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma zdjęcia o id {image_id}.")
    if image.uploaded_by != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Można usuwać tylko własne zdjęcia.")
    image.deleted_at = datetime.now(UTC).replace(tzinfo=None)
    await db.commit()
