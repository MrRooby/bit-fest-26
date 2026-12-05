"""Wspólne zależności FastAPI: sesja bazy i bieżący użytkownik (nagłówek `X-User`, bez logowania w MVP)."""

from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.core.models import User

DbSession = Annotated[AsyncSession, Depends(get_db)]


async def _user_by_username(db: AsyncSession, username: str) -> User:
    user = await db.scalar(select(User).where(User.username == username.strip()))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=f"Nie ma użytkownika {username!r}.")
    return user


async def get_current_user(
    db: DbSession,
    x_user: Annotated[str | None, Header(alias="X-User")] = None,
) -> User:
    """Użytkownik z nagłówka `X-User` (nick). Brak nagłówka → 401, nieznany nick → 404.

    Później podmieniane na prawdziwe logowanie; endpointy korzystają tylko z tej zależności.
    """
    if not x_user or not x_user.strip():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Brak nagłówka X-User z nickiem użytkownika.")
    return await _user_by_username(db, x_user)


async def get_optional_user(
    db: DbSession,
    x_user: Annotated[str | None, Header(alias="X-User")] = None,
) -> User | None:
    """Jak `get_current_user`, ale bez nagłówka zwraca `None` (dla endpointów odczytu)."""
    if not x_user or not x_user.strip():
        return None
    return await _user_by_username(db, x_user)


CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]
