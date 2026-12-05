"""Schematy Pydantic v2 modułu `notifications` (powiadomienia liczone z istniejących tabel)."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.core.pagination import Page

NotificationType = Literal["message", "price", "listing"]


class NotificationOut(BaseModel):
    """Jedno powiadomienie z celem nawigacji.

    - `message`: `listing_id` i `with_username` (nick rozmówcy, tylko gdy jestem wystawiającym),
    - `price`: `item_type` i `item_id`,
    - `listing`: `listing_id` nowego ogłoszenia oraz `item_type` i `item_id` przedmiotu.
    """

    id: str
    type: NotificationType
    title: str
    body: str
    created_at: datetime
    listing_id: int | None = None
    with_username: str | None = None
    item_type: Literal["component", "device"] | None = None
    item_id: int | None = None
    count: int = 1


class NotificationPage(Page[NotificationOut]):
    """Strona powiadomień: `since` użyte w zapytaniu i `now` (czas bazy) do zapamiętania przez aplikację."""

    since: datetime
    now: datetime
