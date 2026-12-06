"""Schematy Pydantic v2 modułu `forum` (wątki, posty i swobodne tagi wątków)."""

import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints, field_validator

# Kolumna TEXT ma 65 535 bajtów; 10 000 znaków utf8mb4 mieści się z zapasem.
PostContent = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10_000)]
ThreadTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]


TAG_MAX_LENGTH = 32
TAGS_PER_THREAD = 5

ThreadSort = Literal["active", "newest", "popular", "unanswered"]

_TAG_SPACES = re.compile(r"\s+")
_TAG_DISALLOWED = re.compile(r"[^a-z0-9ąćęłńóśźż_-]")
_TAG_DASHES = re.compile(r"-{2,}")


def normalize_tag(raw: str) -> str:
    """Tag w postaci zapisywanej w bazie: małe litery, `-` zamiast spacji, tylko litery PL/EN,
    cyfry, `-` i `_`. Pozostałe znaki są pomijane (np. „#DIY” → „diy”); wynik może być pusty."""
    tag = _TAG_SPACES.sub("-", raw.strip().lower())
    tag = _TAG_DASHES.sub("-", _TAG_DISALLOWED.sub("", tag))
    return tag.strip("-_")


def normalize_tags(raw: list[str]) -> list[str]:
    """Znormalizowane tagi bez pustych i bez powtórzeń, w kolejności podania."""
    tags: list[str] = []
    for item in raw:
        tag = normalize_tag(item)
        if tag and tag not in tags:
            tags.append(tag)
    return tags


class ThreadCreate(BaseModel):
    """Nowy wątek z pierwszym postem i opcjonalnymi tagami."""

    title: ThreadTitle
    content: PostContent
    tags: list[str] = []

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: list[str]) -> list[str]:
        tags = normalize_tags(value)
        if len(tags) > TAGS_PER_THREAD:
            raise ValueError(f"Wątek może mieć najwyżej {TAGS_PER_THREAD} tagów.")
        too_long = [t for t in tags if len(t) > TAG_MAX_LENGTH]
        if too_long:
            raise ValueError(f"Tag może mieć najwyżej {TAG_MAX_LENGTH} znaki: {too_long[0]}")
        return tags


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
    tags: list[str]
    created_at: datetime
    last_post_at: datetime


class ThreadDetail(BaseModel):
    """Wątek ze wszystkimi postami (od najstarszego)."""

    id: int
    title: str
    author: str
    tags: list[str]
    created_at: datetime
    posts: list[PostOut]


class TagCount(BaseModel):
    """Tag z liczbą wątków, które go mają."""

    tag: str
    thread_count: int
