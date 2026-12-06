"""Endpointy modułu `users` (patrz API.md): użytkownicy, historia punktów i ranking."""

from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.modules.users import service
from app.modules.users.schemas import (
    LeaderboardEntry,
    MeResponse,
    PointEventOut,
    PublicProfile,
    UserCreate,
    UserSummary,
)

router = APIRouter(prefix="/api", tags=["users"])


@router.get("/users", response_model=Page[UserSummary])
async def list_users(db: DbSession, page: Paging) -> Page[UserSummary]:
    """Lista użytkowników (do wyboru nicka w aplikacji)."""
    return await service.list_users(db, page)


@router.post("/users", response_model=MeResponse, status_code=status.HTTP_201_CREATED)
async def create_user(data: UserCreate, db: DbSession) -> MeResponse:
    """Tworzy użytkownika (nick, e-mail). Zajęty nick lub e-mail → 409."""
    return await service.create_user(db, data)


@router.get("/users/me", response_model=MeResponse)
async def get_me(user: CurrentUser, db: DbSession) -> MeResponse:
    """Profil użytkownika z nagłówka `X-User`: punkty, poziom i zdjęcie profilowe."""
    return await service.me_with_avatar(db, user)


@router.get("/users/me/points", response_model=Page[PointEventOut])
async def my_points(user: CurrentUser, db: DbSession, page: Paging) -> Page[PointEventOut]:
    """Historia moich punktów (najnowsze pierwsze)."""
    return await service.point_history(db, user, page)


@router.get("/users/{username}", response_model=PublicProfile)
async def get_profile(username: str, db: DbSession) -> PublicProfile:
    """Publiczny profil: punkty, poziom, aktywne ogłoszenia."""
    return await service.public_profile(db, username)


@router.get("/leaderboard", response_model=Page[LeaderboardEntry])
async def get_leaderboard(db: DbSession, page: Paging) -> Page[LeaderboardEntry]:
    """Ranking użytkowników według punktów."""
    return await service.leaderboard(db, page)
