"""Schematy Pydantic v2 modułu `forum` (wątki i posty)."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

# Kolumna TEXT ma 65 535 bajtów; 10 000 znaków utf8mb4 mieści się z zapasem.
PostContent = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10_000)]
ThreadTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]


class ThreadCreate(BaseModel):
    """Nowy wątek z pierwszym postem."""

    title: ThreadTitle
    content: PostContent


class PostCreate(BaseModel):
    """Odpowiedź w wątku albo nowa treść edytowanego posta."""

    content: PostContent


class PostOut(BaseModel):
    """Post z nickiem i poziomem autora."""

    id: int
    thread_id: int
    author: str
    author_level: int
    content: str
    created_at: datetime
    updated_at: datetime


class ThreadSummary(BaseModel):
    """Wątek na liście: autor, liczba odpowiedzi (bez pierwszego posta), ostatnia aktywność."""

    id: int
    title: str
    author: str
    reply_count: int
    created_at: datetime
    last_post_at: datetime


class ThreadDetail(BaseModel):
    """Wątek ze wszystkimi postami (od najstarszego)."""

    id: int
    title: str
    author: str
    created_at: datetime
    posts: list[PostOut]
