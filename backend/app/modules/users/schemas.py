"""Schematy Pydantic v2 modułu `users` (profile, ranking, historia punktów)."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from app.core.trust import TrustRank

# Nick: litery, cyfry, `_`, `.`, `-` (bez spacji, bo trafia do nagłówka X-User).
USERNAME_PATTERN = r"^[A-Za-z0-9_.\-]{3,50}$"
# Prosta walidacja e-maila (bez dodatkowej zależności `email-validator`).
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
# Zarezerwowane, bo kolidują ze ścieżką `/users/me`.
RESERVED_USERNAMES = frozenset({"me"})


class UserCreate(BaseModel):
    """Nowy użytkownik: tylko nick i e-mail (bez hasła w MVP)."""

    username: str = Field(pattern=USERNAME_PATTERN)
    email: str = Field(max_length=255, pattern=EMAIL_PATTERN)

    @field_validator("username", "email", mode="before")
    @classmethod
    def _strip(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("username")
    @classmethod
    def _not_reserved(cls, value: str) -> str:
        if value.casefold() in RESERVED_USERNAMES:
            raise ValueError("Ten nick jest zarezerwowany.")
        return value


class UserSummary(BaseModel):
    """Użytkownik na liście (bez e-maila)."""

    username: str
    points: int
    level: int
    # Ścieżka do aktualnego zdjęcia profilowego (`GET /api/images/{id}?v=…`) albo brak.
    avatar_url: str | None = None


class LeaderboardEntry(UserSummary):
    """Pozycja w rankingu (numer miejsca liczony od 1)."""

    position: int


class MeResponse(BaseModel):
    """Profil bieżącego użytkownika (z nagłówka X-User); e-mail widzi tylko właściciel."""

    id: int
    username: str
    email: str
    points: int
    level: int
    created_at: datetime
    avatar_url: str | None = None


class PublicListing(BaseModel):
    """Aktywne ogłoszenie na publicznym profilu."""

    id: int
    type: str
    title: str
    price: Decimal | None
    trust_points: int
    trust_rank: TrustRank
    created_at: datetime


class PublicProfile(BaseModel):
    """Publiczny profil: punkty, poziom i aktywne ogłoszenia (bez e-maila)."""

    username: str
    points: int
    level: int
    created_at: datetime
    avatar_url: str | None = None
    listings: list[PublicListing]


class PointEventOut(BaseModel):
    """Wpis z historii punktów."""

    id: int
    action: str
    ref_id: int | None
    points: int
    created_at: datetime
