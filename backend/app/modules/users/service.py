"""Logika modułu `users`: lista, tworzenie, profile, historia punktów i ranking."""

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import Listing, PointEvent, User
from app.core.pagination import Page, PageParams
from app.core.points import level_for
from app.core.trust import trust_rank
from app.modules.users.schemas import (
    LeaderboardEntry,
    MeResponse,
    PointEventOut,
    PublicListing,
    PublicProfile,
    UserCreate,
    UserSummary,
)


# Konto systemowe (autor danych startowych) nie pokazuje się w listach, rankingu ani profilach.
SYSTEM_USERNAME = "system"
_VISIBLE = User.username != SYSTEM_USERNAME


def _summary(user: User) -> UserSummary:
    return UserSummary(username=user.username, points=user.points, level=level_for(user.points))


def me_response(user: User) -> MeResponse:
    return MeResponse(
        id=user.id,
        username=user.username,
        email=user.email,
        points=user.points,
        level=level_for(user.points),
        created_at=user.created_at,
    )


async def list_users(db: AsyncSession, page: PageParams) -> Page[UserSummary]:
    total = await db.scalar(select(func.count()).select_from(User).where(_VISIBLE))
    users = await db.scalars(
        select(User).where(_VISIBLE).order_by(User.username).limit(page.limit).offset(page.offset)
    )
    return Page(items=[_summary(u) for u in users], total=total or 0, limit=page.limit, offset=page.offset)


async def create_user(db: AsyncSession, data: UserCreate) -> MeResponse:
    taken = await db.scalar(
        select(User).where(or_(User.username == data.username, User.email == data.email))
    )
    if taken is not None:
        field = "nick" if taken.username.casefold() == data.username.casefold() else "e-mail"
        raise HTTPException(status.HTTP_409_CONFLICT, detail=f"Ten {field} jest już zajęty.")

    # Bez logowania w MVP: "!" oznacza konto bez hasła.
    user = User(username=data.username, email=data.email, password_hash="!", points=0)
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Nick lub e-mail jest już zajęty.") from exc
    await db.refresh(user)
    return me_response(user)


async def public_profile(db: AsyncSession, username: str) -> PublicProfile:
    user = await db.scalar(select(User).where(User.username == username, _VISIBLE))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma użytkownika {username!r}.")
    listings = await db.scalars(
        select(Listing)
        .where(Listing.user_id == user.id, Listing.is_active.is_(True))
        .order_by(Listing.created_at.desc(), Listing.id.desc())
    )
    return PublicProfile(
        username=user.username,
        points=user.points,
        level=level_for(user.points),
        created_at=user.created_at,
        listings=[
            PublicListing(
                id=listing.id,
                type=listing.type,
                title=listing.title,
                price=listing.price,
                trust_points=listing.trust_points,
                trust_rank=trust_rank(listing.trust_points),
                created_at=listing.created_at,
            )
            for listing in listings
        ],
    )


async def point_history(db: AsyncSession, user: User, page: PageParams) -> Page[PointEventOut]:
    total = await db.scalar(
        select(func.count()).select_from(PointEvent).where(PointEvent.user_id == user.id)
    )
    events = await db.scalars(
        select(PointEvent)
        .where(PointEvent.user_id == user.id)
        .order_by(PointEvent.created_at.desc(), PointEvent.id.desc())
        .limit(page.limit)
        .offset(page.offset)
    )
    return Page(
        items=[
            PointEventOut(id=e.id, action=e.action, ref_id=e.ref_id, points=e.points, created_at=e.created_at)
            for e in events
        ],
        total=total or 0,
        limit=page.limit,
        offset=page.offset,
    )


async def leaderboard(db: AsyncSession, page: PageParams) -> Page[LeaderboardEntry]:
    total = await db.scalar(select(func.count()).select_from(User).where(_VISIBLE))
    users = await db.scalars(
        select(User)
        .where(_VISIBLE)
        .order_by(User.points.desc(), User.username)
        .limit(page.limit)
        .offset(page.offset)
    )
    return Page(
        items=[
            LeaderboardEntry(position=page.offset + i + 1, **_summary(u).model_dump())
            for i, u in enumerate(users)
        ],
        total=total or 0,
        limit=page.limit,
        offset=page.offset,
    )
