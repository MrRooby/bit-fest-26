"""Endpointy modułu `forum` (patrz API.md): wątki, posty i tagi wątków."""

from typing import Annotated

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.modules.forum import service
from app.modules.forum.schemas import (
    PostCreate,
    PostOut,
    TagCount,
    ThreadCreate,
    ThreadDetail,
    ThreadSort,
    ThreadSummary,
)

router = APIRouter(prefix="/api", tags=["forum"])


@router.get("/forum/threads", response_model=Page[ThreadSummary])
async def list_threads(
    db: DbSession,
    page: Paging,
    tag: Annotated[list[str] | None, Query(description="Tag; powtórzony zawęża do wątków z wszystkimi tagami.")] = None,
    tags: Annotated[str | None, Query(description="Tagi po przecinku (jak powtórzony `tag`).")] = None,
    q: Annotated[str | None, Query(max_length=100, description="Fraza w tytule albo w tagach.")] = None,
    sort: ThreadSort = "active",
) -> Page[ThreadSummary]:
    """Lista wątków z autorem, liczbą odpowiedzi i tagami.

    Sortowanie: `active` (ostatnia aktywność), `newest` (data założenia), `popular` (najwięcej
    odpowiedzi), `unanswered` (tylko wątki bez odpowiedzi, najnowsze pierwsze).
    """
    wanted = [*(tag or []), *(tags.split(",") if tags else [])]
    return await service.list_threads(db, page, tags=wanted, q=q, sort=sort)


@router.get("/forum/tags", response_model=list[TagCount])
async def list_tags(db: DbSession, limit: Annotated[int, Query(ge=1, le=100)] = 20) -> list[TagCount]:
    """Najpopularniejsze tagi wątków z liczbą wątków (podpowiedzi i filtry)."""
    return await service.list_tags(db, limit)


@router.post("/forum/threads", response_model=ThreadDetail, status_code=status.HTTP_201_CREATED)
async def create_thread(data: ThreadCreate, user: CurrentUser, db: DbSession) -> ThreadDetail:
    """Nowy wątek z pierwszym postem (punkty `forum_post_added`)."""
    return await service.create_thread(db, user, data)


@router.get("/forum/threads/{thread_id}", response_model=ThreadDetail)
async def get_thread(thread_id: int, db: DbSession) -> ThreadDetail:
    """Wątek z postami, nickami i poziomami autorów."""
    return await service.get_thread(db, thread_id)


@router.post("/forum/threads/{thread_id}/posts", response_model=PostOut, status_code=status.HTTP_201_CREATED)
async def add_post(thread_id: int, data: PostCreate, user: CurrentUser, db: DbSession) -> PostOut:
    """Odpowiedź w wątku (punkty `forum_post_added`)."""
    return await service.add_post(db, user, thread_id, data)


@router.patch("/forum/posts/{post_id}", response_model=PostOut)
async def edit_post(post_id: int, data: PostCreate, user: CurrentUser, db: DbSession) -> PostOut:
    """Edycja własnego posta."""
    return await service.edit_post(db, user, post_id, data)


@router.delete("/forum/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(post_id: int, user: CurrentUser, db: DbSession) -> None:
    """Usunięcie własnego posta."""
    await service.delete_post(db, user, post_id)
