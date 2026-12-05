# Architektura backendu

## Stack

| Warstwa | W kodzie |
|---|---|
| Framework | FastAPI, Python 3.12+ (`backend/pyproject.toml`) |
| Projekt i zależności | `uv` (`uv.lock`) |
| Ustawienia | `pydantic-settings` (`app/core/config.py`) |
| Baza | MariaDB 11.4, SQLAlchemy 2.0 async, sterownik `aiomysql` |
| Schemat | tylko `db/schema.sql`, bez migracji i bez `create_all` |
| Obrazy | Pillow (przez `modules/identification/image_utils.py`) |
| Testy | `pytest`, `pytest-asyncio` (`asyncio_mode = "auto"`), `httpx` |

`pymysql` jest przypięty do `>=1.1,<1.2` z powodu błędu w `aiomysql` 0.3.2 przy nowszym `pymysql`. Nie podbijaj tej wersji bez sprawdzenia testów.

## Układ katalogów

```text
backend/
├── app/
│   ├── main.py            # create_app(), MODULE_ROUTERS, lifespan, /api/server, /health
│   ├── core/
│   │   ├── config.py      # CoreSettings + get_settings() (lru_cache)
│   │   ├── db.py          # silnik, sessionmaker, get_db, dispose_engine
│   │   ├── deps.py        # DbSession, CurrentUser, OptionalUser (nagłówek X-User)
│   │   ├── models.py      # wszystkie modele ORM (mapują tabele z db/schema.sql)
│   │   ├── pagination.py  # Paging (limit/offset), Page[T]
│   │   ├── points.py      # award(), level_for(), vote_weight_for()
│   │   └── trust.py       # trust_rank(), progi rang zaufania
│   └── modules/
│       └── <moduł>/
│           ├── router.py  # APIRouter(prefix="/api", tags=[...]), cienkie funkcje
│           ├── schemas.py # modele Pydantic v2 (wejście i wyjście)
│           └── service.py # logika, zapytania, HTTPException, commit
├── tests/<moduł>/          # testy modułu, wspólne fixtures w tests/conftest.py
├── scripts/                # eval_llm.py, eval_vlm.py (moduły AI)
├── Dockerfile
└── pyproject.toml
```

Zasady konwencji:

- Każdy moduł ma `router.py`, `schemas.py`, `service.py`. Nie ma `repository.py` ani `models.py` w modułach: modele są wspólne w `core/models.py`.
- Wyjątki: `inventory/stock.py` (wspólne CTE zapasu, używane też przez `instructions`), `prices/jobs.py` (zadanie w tle), oraz moduły AI (`identification`, `assistant`) z własnym `config.py`, `ai/` i innym formatem błędów.
- Router wywołuje jedną funkcję z `service`. Walidacja reguł, 403/404/409 i `commit()` są w `service.py`.
- Moduły mogą importować się nawzajem tylko w prostych przypadkach: `listings` używa `prices.service.get_medians`, `instructions` używa `inventory.stock`, `images` używa `identification.image_utils`.
- Komentarze, docstringi i komunikaty błędów są po polsku.

## Baza i sesje

- `core/db.py`: `to_sqlalchemy_url()` zamienia `mysql://` / `mariadb://` na `mysql+aiomysql://` i dokłada `charset=utf8mb4`. Silnik tworzony leniwie (`pool_pre_ping`, `pool_recycle=3600`), `expire_on_commit=False`.
- `get_db` daje jedną sesję na żądanie. Nie ma automatycznego commitu: każdy zapis w `service.py` kończy się `await db.commit()`.
- Wartości domyślne (`created_at`, `updated_at`, `trust_points`, `is_active`) ustawia MariaDB (`server_default`). Po zapisie serwisy robią `db.refresh(...)`, ponowny odczyt z `execution_options(populate_existing=True)` albo `db.expire_all()`, żeby zwrócić świeże wartości.
- Złożone zapytania (zapas, `/buildable`, `/missing`, mediany) są pisane jako surowy SQL przez `sqlalchemy.text()` z `bindparam(..., expanding=True)` dla list `IN`.
- Miękkie usuwanie: `deleted_at` mają tabele katalogu, instrukcji i zdjęć (potrzebne paczkom `sync`). Odczyty filtrują `deleted_at IS NULL`.

### Zmiany schematu

- Tabele tworzy tylko `db/schema.sql`, wykonywany przez kontener MariaDB przy pierwszym starcie (pusty wolumen).
- Lokalnie: popraw `db/schema.sql`, potem `docker compose down -v && docker compose up` (dane znikają, seedy wgrywa się ręcznie, patrz `DB.md`).
- Na serwerze z danymi: `schema.sql` się nie wykona, zmianę trzeba wprowadzić ręcznym `ALTER TABLE` / `CREATE TABLE`. Uzgodnij to z człowiekiem.
- Każda zmiana tabeli wymaga zmiany w trzech miejscach: `db/schema.sql`, `app/core/models.py`, `DB.md`.

## Użytkownik: nagłówek `X-User`

Bez logowania i haseł (`core/deps.py`):

| Zależność | Brak nagłówka | Nieznany nick | Wynik |
|---|---|---|---|
| `CurrentUser` | 401 | 404 | `User` |
| `OptionalUser` | `None` | 404 | `User \| None` |

- Nick jest obcinany ze spacji. Nowe konta mają `password_hash = "!"`.
- `X-User` działa także dla nicka `system`, mimo że jest ukryty w listach (patrz `domain-rules.md`).
- Później `get_current_user` ma zostać zamienione na prawdziwe logowanie. Endpointy korzystają tylko z tej zależności, więc nie sprawdzaj nagłówka ręcznie.

## Ustawienia (`core/config.py`)

`CoreSettings` czyta zmienne środowiskowe (nazwa pola wielkimi literami) i plik `.env` z bieżącego katalogu. `get_settings()` jest cache'owane; w testach trzeba wołać `get_settings.cache_clear()`.

| Zmienna | Domyślnie | Znaczenie |
|---|---|---|
| `DATABASE_URL` | lokalna baza `elektro` na `localhost:3306` | URL `mysql://user:hasło@host:port/baza` |
| `SERVER_NAME` | `Elektroświadomość` | zwracane w `/api/server` |
| `POINTS_INSTRUCTION_ADDED` | 20 | punkty za akcje, patrz `domain-rules.md` |
| `POINTS_DEVICE_ADDED` | 15 | |
| `POINTS_ITEM_SOLD` | 10 | |
| `POINTS_COMPONENT_ADDED` | 5 | |
| `POINTS_LISTING_ADDED` | 5 | |
| `POINTS_ITEM_BOUGHT` | 5 | |
| `POINTS_DOC_ADDED` | 3 | |
| `POINTS_FORUM_POST_ADDED` | 2 | |
| `LEVEL_STEP` | 100 | co ile punktów kolejny poziom |
| `VOTE_WEIGHT_CAP` | 5 | maksymalna waga głosu zaufania |
| `IMAGE_MAX_UPLOAD_MB` | 25 | większy upload → 413 |
| `IMAGE_MAX_STORED_MB` | 6 | maksymalny rozmiar zapisanego JPEG |
| `IMAGE_MAX_PX` | 1280 | dłuższy bok po przeskalowaniu |
| `PRICE_RECOMPUTE_ENABLED` | true | włącznik zadania median |
| `PRICE_RECOMPUTE_INTERVAL_HOURS` | 24 | odstęp między przeliczeniami |
| `PRICE_RECOMPUTE_BATCH_SIZE` | 50 | przedmiotów w jednej porcji |
| `PRICE_RECOMPUTE_BATCH_PAUSE_SECONDS` | 2.0 | przerwa między porcjami |
| `PRICE_RECOMPUTE_INITIAL_DELAY_SECONDS` | 60 | opóźnienie pierwszego przeliczenia po starcie |
| `PAGE_DEFAULT_LIMIT` | 50 | domyślne `limit` |
| `PAGE_MAX_LIMIT` | 200 | większe `limit` jest przycinane (bez błędu) |

Moduły AI mają osobne ustawienia: `modules/identification/config.py` (`IDENTIFICATION_ENABLED`, `VLM_*`) i `modules/assistant/config.py` (`ASSISTANT_ENABLED`, `LLM_*`). Przykład w `backend/.env.example`.

W Dockerze obraz nie zawiera `.env`; usługa `backend` w `docker-compose.yml` dostaje tylko zmienne z sekcji `environment` (m.in. `DATABASE_URL`, `IDENTIFICATION_ENABLED`, `VLM_*`, `ASSISTANT_ENABLED`, `LLM_*`). Aby zmienić np. `SERVER_NAME` w kontenerze, trzeba dopisać zmienną do tej sekcji.

## `main.py` i `lifespan`

- `create_app(settings=, provider=, catalog=)` buduje aplikację. Argumenty służą testom modułu identyfikacji (podmiana dostawcy VLM i katalogu).
- `lifespan`:
  1. `setup_identification(app, ...)` — singleton dostawcy VLM i serwis identyfikacji w `app.state`.
  2. `start_price_job(app)` — pętla `asyncio` przeliczająca mediany (pomijana przy `PRICE_RECOMPUTE_ENABLED=false`). Pierwsze przeliczenie po `PRICE_RECOMPUTE_INITIAL_DELAY_SECONDS`, więc start nie dotyka bazy. Błąd jest logowany, pętla czeka na kolejny termin.
  3. Przy zamykaniu: `stop_price_job`, `shutdown_identification`, `dispose_engine`.
- Routery: najpierw `identification_router`, potem każdy z `MODULE_ROUTERS` (kolejność: users, catalog, instructions, inventory, listings, messages, forum, votes, prices, images, sync, notifications).
- Własny handler `RequestValidationError`: dla ścieżek `/api/identification*` zwraca `{"error": "validation_error", "message": ...}`, dla reszty standardowe 422 FastAPI.

## Stronicowanie (`core/pagination.py`)

- W routerze: parametr `paging: Paging` (albo `page: Paging`). Query: `limit` (≥1, domyślnie 50, przycinane do 200), `offset` (≥0, domyślnie 0).
- Odpowiedź listy: `Page[T]` = `{"items": [...], "total": N, "limit": L, "offset": O}`.
- Serwisy liczą `total` osobnym `SELECT COUNT(*)` z tymi samymi warunkami.

## Błędy

- Moduły zwykłe: `HTTPException` → `{"detail": "komunikat po polsku"}`. Walidacja Pydantic → 422 z listą błędów w `detail`.
- Używane kody: 401 (brak `X-User`), 403 (nie autor/właściciel, głos na własną treść, reguły czatu), 404 (brak rekordu lub nicka), 409 (duplikat, stan nie pozwala), 413 i 415 (zdjęcia), 422 (walidacja i reguły biznesowe), 304 (`If-None-Match` przy pliku zdjęcia).
- Moduł identyfikacji ma własny format `{"error": "...", "message": "..."}` i kody 502/503/504 (patrz `docs/vlm/api_contract.md`).

## Uruchomienie

- Docker: usługa `backend` w `docker-compose.yml` (obraz z `backend/Dockerfile`, `uvicorn app.main:app` na porcie 8000, healthcheck na `/health`), zależna od zdrowej usługi `db`. URL bazy w sieci Dockera: host `db`, port 3306.
- Lokalnie: `cd backend && uv sync && uv run uvicorn app.main:app --reload` z ustawionym `DATABASE_URL`.
- Swagger: `/docs`.

## Rozbieżności z `API.md`

Stan na moment pisania; kod jest źródłem prawdy.

- Sterownik bazy to `aiomysql`, nie `asyncmy`.
- Moduły nie mają `repository.py` ani `models.py`; modele są w `core/models.py`. Nie ma `core/security.py` ani modułu `modules/points` (punkty są w `core/points.py`, a endpointy `/users/me/points` i `/leaderboard` w module `users`).
- `docker-compose.yml` nadal wystawia port bazy (`${DB_PORT:-3306}:3306`), a `API.md` mówi, że port bazy przestaje być wystawiany.
- `GET /devices/{id}` nie zwraca zdjęć (ani `GET /components/{id}`); zdjęcia pobiera się z `GET /api/images?item_type=&item_id=`. Szczegóły instrukcji i ogłoszenia zwracają zdjęcia.
- Katalog nie ma endpointów usuwania komponentów ani urządzeń (miękko usuwane są tylko powiązania: zawartość, nazwy handlowe, EAN).
- Mediany w katalogu są listą `prices: [{period, median_price, sales_count, computed_at}]`, a w szczegółach ogłoszenia obiektem `medians: {week, month, all}` (ten sam format co `/api/prices`).
- `/listings` bez `active` zwraca aktywne i zamknięte.
- Cenę (`price`) można podać tylko w ogłoszeniu `sell` (inaczej 422).
- `GET /instructions` ma dodatkowy parametr `q` (szukanie w tytule).
- Paczka `/sync/instructions` nie ma parametru `images`; zdjęcia są tylko w `/sync/catalog?images=true` i tylko dla komponentów i urządzeń.
- Kody błędów spoza listy w `API.md`: 413, 415, 304. Kod 400 nie jest używany. `limit > 200` jest przycinany, nie daje błędu.
- Moduł `assistant` ma już własny `router.py`, `MariaDBKnowledgeLookup` (`mariadb_knowledge.py`) i jest podpięty w `main.py` (`/api/assistant/status`, `/api/assistant/ask`, szczegóły w `docs/llm/api_contract.md`).
