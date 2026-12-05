"""Endpointy modułu `images` (patrz API.md): upload, plik, lista z atrybucją, usuwanie."""

from typing import Annotated

from fastapi import APIRouter, File, Form, Query, Request, Response, UploadFile, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.modules.images import service
from app.modules.images.schemas import ImageItemType, ImageMeta

router = APIRouter(prefix="/api", tags=["images"])

# Zdjęcie o danym id się nie zmienia (można je tylko usunąć), więc klient może je długo trzymać.
CACHE_CONTROL = "public, max-age=86400"


@router.post("/images", response_model=ImageMeta, status_code=status.HTTP_201_CREATED)
async def upload_image(
    user: CurrentUser,
    db: DbSession,
    file: Annotated[UploadFile, File()],
    item_type: Annotated[ImageItemType, Form()],
    item_id: Annotated[int, Form(ge=1)],
) -> ImageMeta:
    """Upload zdjęcia: za duże → 413, nie-obraz → 415. Zapis jako JPEG bez EXIF."""
    return await service.upload_image(db, user, item_type, item_id, file)


@router.get("/images", response_model=Page[ImageMeta])
async def list_images(
    db: DbSession,
    page: Paging,
    item_type: Annotated[ImageItemType, Query()],
    item_id: Annotated[int, Query(ge=1)],
) -> Page[ImageMeta]:
    """Lista zdjęć rekordu z atrybucją (bez danych binarnych)."""
    return await service.list_images(db, item_type, item_id, page)


@router.get(
    "/images/{image_id}",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}, "description": "Plik zdjęcia."}},
)
async def get_image(image_id: int, request: Request, db: DbSession) -> Response:
    """Plik zdjęcia z nagłówkami cache (`Cache-Control`, `ETag`, obsługa `If-None-Match`)."""
    data, mime_type, updated_at = await service.get_file(db, image_id)
    etag = f'"img-{image_id}-{int(updated_at.timestamp())}"'
    headers = {"Cache-Control": CACHE_CONTROL, "ETag": etag}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    return Response(content=data, media_type=mime_type, headers=headers)


@router.delete("/images/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_image(image_id: int, user: CurrentUser, db: DbSession) -> None:
    """Usunięcie własnego zdjęcia (miękkie, `deleted_at`)."""
    await service.delete_image(db, user, image_id)
