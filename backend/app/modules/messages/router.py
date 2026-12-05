"""Endpointy modułu `messages` (patrz API.md): czat przy ogłoszeniach."""

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.modules.messages import service
from app.modules.messages.schemas import ConversationOut, MessageCreate, MessageOut, UnreadCount

router = APIRouter(prefix="/api", tags=["messages"])


@router.get("/messages", response_model=Page[ConversationOut])
async def list_conversations(user: CurrentUser, db: DbSession, page: Paging) -> Page[ConversationOut]:
    """Moje rozmowy (ostatnio aktywne pierwsze) z liczbą nieprzeczytanych."""
    return await service.list_conversations(db, user, page)


@router.get("/messages/unread", response_model=UnreadCount)
async def unread(user: CurrentUser, db: DbSession) -> UnreadCount:
    """Liczba nieprzeczytanych wiadomości (znaczek na zakładce)."""
    return await service.unread_count(db, user)


@router.get("/listings/{listing_id}/messages", response_model=Page[MessageOut])
async def get_conversation(
    listing_id: int,
    user: CurrentUser,
    db: DbSession,
    page: Paging,
    with_: str | None = Query(default=None, alias="with"),
) -> Page[MessageOut]:
    """Rozmowa przy ogłoszeniu (od najstarszej). Wystawiający podaje `with=<nick>`. Oznacza jako przeczytane."""
    return await service.get_conversation(db, user, listing_id, with_, page)


@router.post("/listings/{listing_id}/messages", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def send_message(listing_id: int, data: MessageCreate, user: CurrentUser, db: DbSession) -> MessageOut:
    """Wiadomość w sprawie ogłoszenia. Wystawiający podaje `to` (komu odpowiada)."""
    return await service.send_message(db, user, listing_id, data)
