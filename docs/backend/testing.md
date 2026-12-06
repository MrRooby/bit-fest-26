# Testy

## Uruchomienie

Testy API działają na prawdziwej MariaDB (mediany używają `MEDIAN()` z MariaDB, nie da się ich podmienić na SQLite).

1. Postaw osobną MariaDB do testów, np. kontener na porcie 3307:

   ```bash
   docker run -d --name elektro-test-db \
     -e MARIADB_ROOT_PASSWORD=<hasło> \
     -p 127.0.0.1:3307:3306 mariadb:11.4
   ```

2. Uruchom testy z `backend/`:

   ```bash
   cd backend
   TEST_MARIADB_URL='mysql://root:<hasło>@127.0.0.1:3307/test' uv run pytest
   uv run pytest tests/listings -q        # jeden moduł
   uv run pytest tests/listings -k sold   # wybrane testy
   ```

- Bez `TEST_MARIADB_URL` testy wymagające bazy są pomijane (`skip`), a testy jednostkowe (moduły AI, `prices/test_price_job.py`) i tak przechodzą. Zielony wynik bez tej zmiennej nie znaczy, że API działa.
- Konto z `TEST_MARIADB_URL` musi móc tworzyć i usuwać bazy. Nazwa bazy w URL nie ma znaczenia.
- Nie wskazuj produkcyjnej ani deweloperskiej bazy z danymi.

## Fixtures (`tests/conftest.py`)

| Fixture | Zakres | Co robi |
|---|---|---|
| `test_database_url` | moduł (plik testów) | tworzy bazę `elektro_t_<losowe>`, wykonuje `db/schema.sql` i seedy `seed.sql`, `seed2.sql`, `seed_users.sql`, `seed_content.sql`; usuwa ją po pliku |
| `configured_db` | test | ustawia `DATABASE_URL` na bazę testową, `PRICE_RECOMPUTE_ENABLED=false`, czyści `get_settings` i silnik |
| `api_client` | test | `httpx.AsyncClient` z `ASGITransport` na `create_app()`, `base_url="http://test"` |
| `db_session` | test | sesja SQLAlchemy na tej samej bazie, do sprawdzania stanu |

- Seedy `seed_photos.sql` i `seed_listing_photos.sql` nie są wgrywane w testach.
- Użytkownicy z seedów: `mrrooby`, `harry`, `salaan`, `samara_morgaan`, `awrness`, `arcy_morderca` (oraz ukryty `system`).
- Nagłówek: `headers={"X-User": "mrrooby"}`. W plikach testów zwykle stałe `MRROOBY = {"X-User": "mrrooby"}`.
- Testy w jednym pliku dzielą bazę, a kolejność nie jest gwarantowana jako izolacja. Twórz własne dane w teście albo sprawdzaj zmiany względne (np. „punkty wzrosły o 5”), a nie stany absolutne.
- `ASGITransport` nie uruchamia `lifespan`, więc zadanie median nie startuje. Moduł identyfikacji testuje się przez `fastapi.testclient.TestClient` z `create_app(settings=..., provider=..., catalog=...)`, który uruchamia `lifespan`.
- Mediany w testach: wywołaj `recompute_prices(db_session, pause_seconds=0, now=...)` z `app.modules.prices.service`.

## Pułapki

- **Odczyt po zapisie przez API.** `db_session` trzyma transakcję w REPEATABLE READ i nie widzi zmian zatwierdzonych później przez API. Przed sprawdzeniem bazy zrób `await db_session.rollback()`:

  ```python
  async def _points(db: AsyncSession, username: str) -> int:
      await db.rollback()  # nowa transakcja: widać zmiany zatwierdzone przez API
      return await db.scalar(select(User.points).where(User.username == username)) or 0
  ```

- **`pymysql` przypięty `<1.2`** (`pyproject.toml`) z powodu błędu `aiomysql` 0.3.2 z nowszym `pymysql`. Fixtures używają też `pymysql` bezpośrednio do tworzenia bazy (`MULTI_STATEMENTS`).
- **Cache ustawień.** Po zmianie zmiennych środowiskowych w teście wołaj `get_settings.cache_clear()` i `await dispose_engine()` (robi to `configured_db`).
- **Testy AI** (`tests/assistant`, `tests/identification`) nie łączą się z siecią (`httpx.MockTransport`). `tests/assistant/conftest.py` usuwa zmienne `ASSISTANT_*` i `LLM_*` ze środowiska.
- **Format błędów** identyfikacji (`{error, message}`) różni się od reszty (`{detail}`).

## Układ

```text
backend/tests/
├── conftest.py            # wspólne fixtures (baza, klient, sesja)
├── <moduł>/__init__.py
└── <moduł>/test_*.py      # np. tests/listings/test_listings_api.py
```

Nowy moduł: katalog `tests/<moduł>/` z `__init__.py` i `test_<moduł>_api.py`. Funkcje testowe są `async def` (bez dekoratora, `asyncio_mode = "auto"`).
