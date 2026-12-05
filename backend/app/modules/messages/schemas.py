"""Schematy Pydantic v2 modułu `messages` (czat przy ogłoszeniach)."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

# Kolumna TEXT ma 65 535 bajtów; 5 000 znaków utf8mb4 mieści się z zapasem.
MessageBody = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5_000)]


class MessageCreate(BaseModel):
    """Nowa wiadomość. `to` podaje tylko wystawiający (komu odpowiada); zainteresowany pisze do wystawiającego."""

    body: MessageBody
    to: str | None = None


class MessageOut(BaseModel):
    id: int
    listing_id: int
    sender: str
    recipient: str
    body: str
    read_at: datetime | None
    created_at: datetime


class ConversationOut(BaseModel):
    """Rozmowa na liście: ogłoszenie, druga osoba, ostatnia wiadomość, liczba nieprzeczytanych."""

    listing_id: int
    listing_title: str
    listing_is_active: bool
    with_username: str
    last_message: MessageOut
    unread: int


class UnreadCount(BaseModel):
    unread: int
