"""Endpointy modułu `forum` (patrz API.md): wątki i posty."""

from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.modules.forum import service
from app.modules.forum.schemas import PostCreate, PostOut, ThreadCreate, ThreadDetail, ThreadSummary

router = APIRouter(prefix="/api", tags=["forum"])


@router.get("/forum/threads", response_model=Page[ThreadSummary])
async def list_threads(db: DbSession, page: Paging) -> Page[ThreadSummary]:
    """Lista wątków (ostatnio aktywne pierwsze) z autorem i liczbą odpowiedzi."""
    return await service.list_threads(db, page)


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
