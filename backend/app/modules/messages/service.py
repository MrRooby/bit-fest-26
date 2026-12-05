"""Logika modułu `messages`: czat przy ogłoszeniu jak na OLX.

Rozmowa to ogłoszenie i dwie osoby: wystawiający i zainteresowany. Zainteresowany pisze zawsze do
wystawiającego; wystawiający odpowiada tylko osobom, które już do niego napisały w tym ogłoszeniu.
Nową rozmowę można zacząć tylko przy aktywnym ogłoszeniu, w istniejącej można pisać dalej.
"""

from fastapi import HTTPException, status
from sqlalchemy import and_, case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.models import Listing, Message, User
from app.core.pagination import Page, PageParams
from app.modules.messages.schemas import ConversationOut, MessageCreate, MessageOut, UnreadCount

Sender = aliased(User, name="sender")
Recipient = aliased(User, name="recipient")


def _out(message: Message, sender: str, recipient: str) -> MessageOut:
    return MessageOut(
        id=message.id,
        listing_id=message.listing_id,
        sender=sender,
        recipient=recipient,
        body=message.body,
        read_at=message.read_at,
        created_at=message.created_at,
    )


def _between(listing_id: int, a: int, b: int):
    return and_(
        Message.listing_id == listing_id,
        or_(
            and_(Message.sender_id == a, Message.recipient_id == b),
            and_(Message.sender_id == b, Message.recipient_id == a),
        ),
    )


async def _get_listing(db: AsyncSession, listing_id: int) -> Listing:
    listing = await db.get(Listing, listing_id)
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma ogłoszenia o id {listing_id}.")
    return listing


async def _user_by_name(db: AsyncSession, username: str) -> User:
    user = await db.scalar(select(User).where(User.username == username))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma użytkownika {username!r}.")
    return user


async def _other_party(db: AsyncSession, listing: Listing, me: User, username: str | None) -> User:
    """Druga osoba rozmowy: dla zainteresowanego zawsze wystawiający, dla wystawiającego `username`."""
    if listing.user_id != me.id:
        author = await db.get(User, listing.user_id)
        if username is not None and username != author.username:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail="Przy cudzym ogłoszeniu można pisać tylko z wystawiającym.",
            )
        return author
    if username is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Podaj nick osoby, z którą rozmawiasz."
        )
    other = await _user_by_name(db, username)
    if other.id == me.id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Nie można pisać do siebie.")
    return other


async def send_message(db: AsyncSession, me: User, listing_id: int, data: MessageCreate) -> MessageOut:
    listing = await _get_listing(db, listing_id)
    other = await _other_party(db, listing, me, data.to)
    existing = await db.scalar(select(Message.id).where(_between(listing.id, me.id, other.id)).limit(1))
    if existing is None:
        if listing.user_id == me.id:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                detail="Wystawiający odpowiada tylko osobom, które napisały w sprawie ogłoszenia.",
            )
        if not listing.is_active:
            raise HTTPException(
                status.HTTP_409_CONFLICT, detail="Ogłoszenie jest zamknięte, nie można zacząć rozmowy."
            )
    message = Message(listing_id=listing.id, sender_id=me.id, recipient_id=other.id, body=data.body)
    db.add(message)
    await db.commit()
    await db.refresh(message)
    return _out(message, me.username, other.username)


async def get_conversation(
    db: AsyncSession, me: User, listing_id: int, with_username: str | None, page: PageParams
) -> Page[MessageOut]:
    """Wiadomości rozmowy od najstarszej; wiadomości do mnie oznacza jako przeczytane."""
    listing = await _get_listing(db, listing_id)
    other = await _other_party(db, listing, me, with_username)
    condition = _between(listing.id, me.id, other.id)

    await db.execute(
        update(Message)
        .where(condition, Message.recipient_id == me.id, Message.read_at.is_(None))
        .values(read_at=func.now())
    )
    await db.commit()

    total = await db.scalar(select(func.count()).select_from(Message).where(condition))
    messages = await db.scalars(
        select(Message).where(condition).order_by(Message.id).limit(page.limit).offset(page.offset)
    )
    names = {me.id: me.username, other.id: other.username}
    return Page(
        items=[_out(m, names[m.sender_id], names[m.recipient_id]) for m in messages],
        total=total or 0,
        limit=page.limit,
        offset=page.offset,
    )


async def list_conversations(db: AsyncSession, me: User, page: PageParams) -> Page[ConversationOut]:
    """Moje rozmowy, ostatnio aktywne pierwsze."""
    other_id = case((Message.sender_id == me.id, Message.recipient_id), else_=Message.sender_id)
    unread = func.sum(case((and_(Message.recipient_id == me.id, Message.read_at.is_(None)), 1), else_=0))
    grouped = (
        select(
            Message.listing_id.label("listing_id"),
            other_id.label("other_id"),
            func.max(Message.id).label("last_id"),
            unread.label("unread"),
        )
        .where(or_(Message.sender_id == me.id, Message.recipient_id == me.id))
        .group_by(Message.listing_id, other_id)
        .subquery()
    )
    total = await db.scalar(select(func.count()).select_from(grouped))
    rows = await db.execute(
        select(Message, Sender.username, Recipient.username, Listing.title, Listing.is_active, grouped.c.unread)
        .join(grouped, grouped.c.last_id == Message.id)
        .join(Sender, Sender.id == Message.sender_id)
        .join(Recipient, Recipient.id == Message.recipient_id)
        .join(Listing, Listing.id == Message.listing_id)
        .order_by(Message.id.desc())
        .limit(page.limit)
        .offset(page.offset)
    )
    items = [
        ConversationOut(
            listing_id=message.listing_id,
            listing_title=title,
            listing_is_active=is_active,
            with_username=recipient if message.sender_id == me.id else sender,
            last_message=_out(message, sender, recipient),
            unread=int(unread_count or 0),
        )
        for message, sender, recipient, title, is_active, unread_count in rows
    ]
    return Page(items=items, total=total or 0, limit=page.limit, offset=page.offset)


async def unread_count(db: AsyncSession, me: User) -> UnreadCount:
    count = await db.scalar(
        select(func.count()).select_from(Message).where(
            Message.recipient_id == me.id, Message.read_at.is_(None)
        )
    )
    return UnreadCount(unread=int(count or 0))
