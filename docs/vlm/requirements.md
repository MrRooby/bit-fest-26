# Wymagania integracyjne modułu VLM (Elektroświadomość)

Dokument opisuje wszystko, czego opcjonalny moduł rozpoznawania komponentów PCB i urządzeń (**VLM**, `backend/app/modules/identification/`) wymaga od backendu, bazy danych, konfiguracji, Docker Compose oraz aplikacji mobilnej.

---

## 1. Wymagania po stronie backendu (FastAPI / Python >= 3.12)

### Zależności (`backend/pyproject.toml`)
- `fastapi>=0.115.0`
- `python-multipart>=0.0.9` (obsługa `multipart/form-data` dla uploadu zdjęć)
- `httpx>=0.27.0`
- `pillow>=10.3.0` (walidacja, korekcja EXIF, usunięcie metadanych i skalowanie w RAM)
- `pydantic>=2.7.0`, `pydantic-settings>=2.2.0`
- `aiomysql>=0.2.0` (wyłącznie odczyt z MariaDB)

### Wpięcie w docelowy `main.py`
Router musi mieć **jedną instancję providera na proces** (singleton w `app.state`), aby semafor `VLM_MAX_CONCURRENCY` i współdzielony `httpx.AsyncClient` działały dla całego backendu:

```python
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.modules.identification.router import (
    router as identification_router,
    setup_identification,
    shutdown_identification,
)
from app.modules.identification.schemas import IdentificationErrorResponse


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_identification(app)  # lub przekazanie własnego catalog=MariaDBCatalogLookup(pool=...)
    try:
        yield
    finally:
        await shutdown_identification(app)


app = FastAPI(lifespan=lifespan)
app.include_router(identification_router)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    if request.url.path.startswith("/api/identification"):
        payload = IdentificationErrorResponse(
            error="validation_error",
            message="Nieprawidłowe dane żądania.",
        ).model_dump()
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content=payload,
        )
    return await request_validation_exception_handler(request, exc)
```

### Zasada opcjonalności i degradacji
- Domyślnie `IDENTIFICATION_ENABLED=false` — community serwer bez GPU i klucza API uruchamia się normalnie; pozostałe endpointy działają bez zmian, a `/api/identification/identify` zwraca `503 ai_disabled`.
- Brak uruchomionej Ollamy przy `IDENTIFICATION_ENABLED=true` **nie** blokuje startu backendu ani `/health` (zależność w `docker-compose.yml` dotyczy tylko `db`).
- Obecnie endpointy `/api/identification/*` nie wymagają logowania (brak zależności `CurrentUser` / nagłówka `X-User` z `app.core.deps`); endpoint `/api/identification/identify` jest chroniony wbudowanym limiterem zapytań per IP (`IDENTIFICATION_RATE_LIMIT_PER_MINUTE`, domyślnie `30`/min, `0` wyłącza limiter). Ewentualne podpięcie auth można dodać przez `dependencies=[Depends(...)]` przy `include_router`.

---

## 2. Wymagania po stronie bazy danych (MariaDB)

- **Brak nowych tabel i brak migracji:** zgodnie z `DB.md` (*„Asystent AI: na razie bez tabel”*), moduł VLM **nie** tworzy żadnych tabel i **nie** wykonuje zapisów (`INSERT`/`UPDATE`/`DELETE`).
- **Wyłącznie odczyt z istniejących tabel (`DB.md`):**
  - `components` (`id`, `part_number`, `name`, `manufacturer`, `category`, `manufacturer_doc_url`, `alldatasheet_url`, `trust_points`, `deleted_at`) — wymagany indeks `(part_number, manufacturer)`.
  - `devices` (`id`, `manufacturer`, `model`, `category`, `manufacturer_doc_url`, `trust_points`, `deleted_at`) — wymagany indeks `UNIQUE (manufacturer, model)`.
  - `device_trade_names` (`device_id`, `trade_name`, `deleted_at`) — wymagany indeks `(trade_name)`.
  - `device_components` (`device_id`, `component_id`, `quantity`, `deleted_at`).
- **Wymagania techniczne SQL:**
  - Silnik InnoDB, kodowanie `utf8mb4` i kolacja case-insensitive (np. `utf8mb4_unicode_ci`).
  - Każde zapytanie filtruje `WHERE deleted_at IS NULL`.
  - Dopasowanie komponentów zwraca **1 najlepszy rekord** (`ORDER BY trust_points DESC, id ASC LIMIT 1`).
- **Podłączenie puli:** przez `DATABASE_URL` (`mysql://`, `mariadb://` lub `mysql+aiomysql://`) w `.env` albo przez przekazanie istniejącej puli `aiomysql.Pool` do `MariaDBCatalogLookup(pool=app_pool)`.
- **Awaria bazy:** w razie wyjątku połączenia/SQL podczas wyszukiwania w katalogu `IdentificationService` loguje ostrzeżenie i zwraca wynik VLM + deterministyczne linki AllDatasheet/SMD bez dopasowań z DB (`matched_component_id: null`), zamiast zwracać `500`.

---

## 3. Wymagania dostawcy VLM i konfiguracja `.env`

| Tryb | Zalecana konfiguracja | Uwagi krytyczne |
|---|---|---|
| **Lokalny self-hosting (GPU >= 8 GB VRAM)** | `VLM_BASE_URL=http://localhost:11434/v1` (lub `http://ollama:11434/v1` w Dockerze), `VLM_MODEL=qwen3-vl:4b-instruct`, `VLM_MAX_CONCURRENCY=1` | **Nie** używać tagu `qwen3-vl:4b` bez `-instruct` (wariant *thinking* wyczerpuje `max_tokens` w polu `reasoning` i zwraca puste `content`). Po stronie serwera Ollamy ustawić **`OLLAMA_CONTEXT_LENGTH=8192`** (domyślne `4096` nie mieści dużych zdjęć PCB z długą odpowiedzią). |
| **Chmura (NVIDIA NIM)** | `VLM_BASE_URL=https://integrate.api.nvidia.com/v1`, `VLM_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b`, `VLM_DISABLE_THINKING=true`, `VLM_MAX_CONCURRENCY=2` | `VLM_DISABLE_THINKING=true` (domyślne) wysyła `chat_template_kwargs: {"enable_thinking": false}` — bez tego Nemotron wyczerpuje `max_tokens` w `reasoning_content`. Uwaga: na testowym kluczu NIM `google/gemma-3-12b-it` zwraca `404`. |
| **Chmura (OpenRouter / vLLM)** | Dowolny endpoint OpenAI-compatible `/v1/chat/completions` | Adapter automatycznie ponawia żądanie bez `response_format` lub `chat_template_kwargs`, jeśli dostawca ich nie obsługuje (HTTP 400/422). |
| **Fallback (opcjonalny)** | `VLM_FALLBACK_BASE_URL`, `VLM_FALLBACK_API_KEY`, `VLM_FALLBACK_MODEL` | Przełącza się automatycznie przy każdym `VLMProviderError` (timeout, zajętość, błąd HTTP, niepoprawny JSON). |

### Pełna lista zmiennych środowiskowych modułu
- `IDENTIFICATION_ENABLED` (domyślnie `false`)
- `DATABASE_URL` (opcjonalnie; brak = `NullCatalogLookup`; w Docker Compose np. `mysql://elektro:haslo@db:3306/elektro`)
- `VLM_PROVIDER` (`openai_compatible`)
- `VLM_BASE_URL`, `VLM_API_KEY`, `VLM_MODEL`
- `VLM_TIMEOUT_SECONDS` (`60`), `VLM_TOTAL_TIMEOUT_SECONDS` (`70`), `VLM_MAX_CONCURRENCY` (`1`), `VLM_QUEUE_TIMEOUT_SECONDS` (`30`)
- `VLM_TEMPERATURE` (`0.1`), `VLM_MAX_TOKENS` (`1500`), `VLM_DISABLE_THINKING` (`true`)
- `VLM_FALLBACK_BASE_URL`, `VLM_FALLBACK_API_KEY`, `VLM_FALLBACK_MODEL`, `VLM_FALLBACK_TIMEOUT_SECONDS` (`60`), `VLM_FALLBACK_MAX_CONCURRENCY` (`2`)
- `IDENTIFICATION_MAX_IMAGE_MB` (`10`), `IDENTIFICATION_MAX_IMAGE_PX` (`1280`)
- `IDENTIFICATION_TEMP_DIR` (opcjonalnie; ścieżka na większym dysku ustawiana jako `tempfile.tempdir` dla uploadów multipart > 1 MB)
- `IDENTIFICATION_RATE_LIMIT_PER_MINUTE` (domyślnie `30`; `0` wyłącza limiter per IP na `POST /api/identification/identify`)

---

## 4. Wymagania Docker Compose i self-hosting (`docker-compose.yml`)

- Start bez AI: `docker compose up -d` uruchamia wyłącznie `db` + `backend`.
- Start z lokalnym VLM: `docker compose --profile ai-local up -d` uruchamia dodatkowo kontener `ollama` (zbindowany do `127.0.0.1:11434`) z `OLLAMA_CONTEXT_LENGTH=8192`.
- Przy pierwszym uruchomieniu z lokalną Ollamą należy pobrać model:
  `docker compose exec ollama ollama pull qwen3-vl:4b-instruct`.
- Schemat bazy `./db/schema.sql` jest montowany w serwisie `db` w `docker-compose.yml`.
- MariaDB (`db`) startuje z `--character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci --max-allowed-packet=64M` (zgodnie z `DB.md` i obsługą zdjęć w pozostałych modułach).

---

## 5. Wymagania po stronie aplikacji mobilnej (React Native)

- Aplikacja mobilna rozmawia **wyłącznie** z backendem (`/api/identification/*`).
- Przesłane zdjęcie nigdy nie jest zapisywane na serwerze ani w tabeli `images` (przetwarzanie w pamięci, EXIF usuwany przed wysłaniem do VLM). Historię skanów i zdjęcia aplikacja przechowuje lokalnie w swoim SQLite.
- Moduł VLM pełni rolę asystenta propozycji (*human-in-the-loop*): nie zapisuje danych do MariaDB — aplikacja pozwala użytkownikowi zatwierdzić rozpoznane komponenty lub urządzenie standardowymi formularzami dodawania do bazy (co dopiero uruchamia `point_events` i weryfikację społecznościową).
- Na podstawie `GET /api/identification/status`:
  - gdy `enabled: false` — ukryć lub wyszarzyć funkcję skanowania AI,
  - gdy `provider_type: "cloud"` — wyświetlić informację, że zdjęcie jest analizowane przez zewnętrzny model AI (bez trwałego zapisu na serwerze).
