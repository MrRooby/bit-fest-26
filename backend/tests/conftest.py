"""Wspólne fixtures testów API na prawdziwej MariaDB.

Testy API wymagają zmiennej `TEST_MARIADB_URL` z kontem mogącym tworzyć bazy, np.
`mysql://root:haslo@127.0.0.1:3307/test`. Bez niej są pomijane (jak test integracyjny modułu AI).

Każdy moduł testowy dostaje świeżą bazę z `db/schema.sql` i danymi startowymi
(`seed.sql`, `seed2.sql`, `seed_users.sql`, `seed_content.sql`), usuwaną po zakończeniu.
Użytkownicy z danych startowych: mrrooby, harry, salaan, samara_morgaan, awrness, arcy_morderca.
"""

import os
import uuid
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from urllib.parse import quote, unquote, urlparse

import httpx
import pymysql
import pytest
from pymysql.constants import CLIENT
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import dispose_engine, get_sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[2]
DB_DIR = REPO_ROOT / "db"
SEED_FILES = ("seed.sql", "seed2.sql", "seed_users.sql", "seed_content.sql")


def _server_params(url: str) -> dict:
    parsed = urlparse(url)
    return {
        "host": parsed.hostname or "127.0.0.1",
        "port": parsed.port or 3306,
        "user": unquote(parsed.username or "root"),
        "password": unquote(parsed.password or ""),
    }


def _run_sql_file(cursor: pymysql.cursors.Cursor, path: Path) -> None:
    cursor.execute(path.read_text(encoding="utf-8"))
    while cursor.nextset():
        pass


@pytest.fixture(scope="module")
def test_database_url() -> Iterator[str]:
    """Tworzy świeżą bazę ze schematem i danymi startowymi; zwraca jej URL."""
    base_url = os.getenv("TEST_MARIADB_URL")
    if not base_url:
        pytest.skip("Brak zmiennej TEST_MARIADB_URL")

    params = _server_params(base_url)
    name = f"elektro_t_{uuid.uuid4().hex[:12]}"
    conn = pymysql.connect(
        **params, charset="utf8mb4", autocommit=True, client_flag=CLIENT.MULTI_STATEMENTS
    )
    try:
        with conn.cursor() as cur:
            cur.execute(f"CREATE DATABASE `{name}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
            cur.execute(f"USE `{name}`")
            _run_sql_file(cur, DB_DIR / "schema.sql")
            for seed in SEED_FILES:
                _run_sql_file(cur, DB_DIR / seed)
        user = quote(params["user"], safe="")
        password = quote(params["password"], safe="")
        yield f"mysql://{user}:{password}@{params['host']}:{params['port']}/{name}"
    finally:
        with conn.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS `{name}`")
        conn.close()


@pytest.fixture
async def configured_db(test_database_url: str, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[str]:
    """Kieruje ustawienia i silnik SQLAlchemy na bazę testową modułu."""
    monkeypatch.setenv("DATABASE_URL", test_database_url)
    monkeypatch.setenv("PRICE_RECOMPUTE_ENABLED", "false")
    get_settings.cache_clear()
    await dispose_engine()
    try:
        yield test_database_url
    finally:
        await dispose_engine()
        get_settings.cache_clear()


@pytest.fixture
async def api_client(configured_db: str) -> AsyncIterator[httpx.AsyncClient]:
    """Klient HTTP do aplikacji na bazie testowej. Nagłówek użytkownika: `headers={"X-User": "mrrooby"}`."""
    from app.main import create_app

    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest.fixture
async def db_session(configured_db: str) -> AsyncIterator[AsyncSession]:
    """Sesja SQLAlchemy na bazie testowej (do sprawdzania stanu bazy w testach)."""
    async with get_sessionmaker()() as session:
        yield session
