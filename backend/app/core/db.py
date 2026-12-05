"""Połączenie z MariaDB przez SQLAlchemy 2.0 async (sterownik aiomysql, ten sam co w module AI)."""

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

_engine: AsyncEngine | None = None
_sessionmaker: async_sessionmaker[AsyncSession] | None = None


def to_sqlalchemy_url(url: str) -> str:
    """Zamienia `mysql://` / `mariadb://` na `mysql+aiomysql://` i dokłada kodowanie utf8mb4."""
    for prefix in ("mysql+aiomysql://", "mariadb://", "mysql://"):
        if url.startswith(prefix):
            url = "mysql+aiomysql://" + url[len(prefix):]
            break
    if "charset=" not in url:
        url += ("&" if "?" in url else "?") + "charset=utf8mb4"
    return url


def get_engine() -> AsyncEngine:
    global _engine, _sessionmaker
    if _engine is None:
        _engine = create_async_engine(
            to_sqlalchemy_url(get_settings().database_url),
            pool_pre_ping=True,
            pool_recycle=3600,
        )
        _sessionmaker = async_sessionmaker(_engine, expire_on_commit=False)
    return _engine


def get_sessionmaker() -> async_sessionmaker[AsyncSession]:
    get_engine()
    assert _sessionmaker is not None
    return _sessionmaker


async def dispose_engine() -> None:
    global _engine, _sessionmaker
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _sessionmaker = None


async def get_db() -> AsyncIterator[AsyncSession]:
    """Zależność FastAPI: sesja na jedno żądanie. Moduły same wołają `commit()` po zapisie."""
    async with get_sessionmaker()() as session:
        yield session
