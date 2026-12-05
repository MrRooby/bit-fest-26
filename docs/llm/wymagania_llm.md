# Moduł LLM (asystent Q&A): co dostarcza i czego wymaga

Dla zespołu pracującego na `kamil_ai` oraz przy integracji z `FARTEK-API` na `master`. Opisuje zakres modułu `backend/app/modules/assistant/`, stan wdrożenia na `kamil_ai` oraz elementy integracyjne z głównym backendem. Kontrakt endpointów: [`api_contract.md`](./api_contract.md).

## Stan wdrożenia i integracji (branch `kamil_ai`)

Zaimplementowano już na `kamil_ai`:
1. **`backend/app/modules/assistant/router.py`**: endpointy `GET /api/assistant/status` i `POST /api/assistant/ask`, `setup_assistant` / `shutdown_assistant` (zarządzanie własnością serwisu i bazy wiedzy), obsługa błędów (`401`, `404`, `422`, `429`, `502`, `503`, `504`).
2. **`backend/app/modules/assistant/mariadb_knowledge.py`**: `MariaDBKnowledgeLookup` na `aiomysql` (tylko odczyt, `autocommit=True`, `pool_recycle=1800`, `init_command="SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci"`, `deleted_at IS NULL`, `trust_points` z `app.core.trust`, `aclose()`) implementujący zarówno `AssistantKnowledgeLookup`, jak i `InventoryKnowledgeLookup`.
3. **Rate limiting per-IP** na `POST /api/assistant/ask` (`ASSISTANT_RATE_LIMIT_PER_MINUTE`, domyślnie `30`, zwraca `429 rate_limited` z nagłówkiem `Retry-After`).
4. **Proponowanie projektów DIY z zapasu użytkownika (Etap 5)**: pole `include_inventory: bool = False` w `AskRequest` oraz nagłówek `X-User` (`401 unauthorized` przy braku, `404 user_not_found` dla nieznanego nicku), rozwijanie zapasu z `inventory_items` i `device_components`, podział na projekty wykonalne w 100% i z brakiem 1–2 części (z licznikiem publicznych posiadaczy i aktywnych ogłoszeń).
5. **Spięcie w `backend/app/main.py` i konfiguracji**: `setup_assistant` / `shutdown_assistant` w `lifespan` z niezależnym zamykaniem zasobów w zagnieżdżonym `try/finally`, wspólny handler `RequestValidationError` dla `("/api/identification", "/api/assistant")`, `assistant_router`, zmienna `ASSISTANT_RATE_LIMIT_PER_MINUTE` w `docker-compose.yml` i `backend/.env.example` oraz testy integracyjne w `backend/tests/assistant/test_assistant_main_integration.py`.

## Do zrobienia po scaleniu `FARTEK-API` do `master`

Po stronie głównego backendu pozostają wyłącznie:
1. Podpięcie w docelowym `main.py` (`setup_assistant` / `shutdown_assistant` w `lifespan`, `assistant_router`, handler `RequestValidationError` dla `/api/assistant` — zachowując kompatybilność `create_app(..., settings=, provider=, catalog=, assistant_settings=, assistant_knowledge=, assistant_service=)`).
2. Opcjonalne przejście z nagłówka `X-User` na wspólną zależność `CurrentUser` / `OptionalUser` z `app.core.deps` oraz ewentualne ujednolicenie/reużycie zapytań z `backend/app/modules/inventory/stock.py` (`USER_STOCK_CTE`, `REQUIREMENTS_CTE`, `user_stock()`, `public_holders()`).
3. Rozdzielenie kluczy `VLM_API_KEY` i `LLM_API_KEY` w produkcyjnym `.env`, jeśli oba moduły korzystają z NVIDIA NIM.
4. Ewentualna decyzja zespołu o ujednoliceniu prefiksów kodów błędów (`ai_*` vs `assistant_*`, punkt 4).

## 0. Podsumowanie

**Moduł LLM na `kamil_ai` dostarcza:**
- moduł `backend/app/modules/assistant/`: konfiguracja (`config.py`), schematy (`schemas.py`), klient OpenAI-compatible (`ai/llm_provider.py`), prompt (`ai/prompts.py`), interfejsy `AssistantKnowledgeLookup` / `InventoryKnowledgeLookup` + implementacja w pamięci (`knowledge.py`) oraz `MariaDBKnowledgeLookup` (`mariadb_knowledge.py`), serwis (`service.py`), mapowanie błędów (`errors.py`), router (`router.py`);
- pełne podpięcie w `backend/app/main.py`, `docker-compose.yml` oraz `backend/.env.example`;
- testy jednostkowe, routera, MariaDB i integracji z `main.py` w `backend/tests/assistant/` bez wywołań sieci;
- `backend/scripts/eval_llm.py` do ręcznych testów na NIM, z danymi demo zamiast bazy.

**Do uruchomienia z pełną funkcjonalnością w środowisku docelowym wymagane jest:**

| Co | Kto | Gdzie |
|---|---|---|
| Utrzymanie podpięcia w `main.py` po scaleniu `FARTEK-API` | osoba scalająca | `backend/app/main.py` (punkt 2) |
| `ASSISTANT_ENABLED=true`, `LLM_API_KEY=nvapi-...` (osobny od `VLM_API_KEY`) w `.env` | osoba stawiająca serwer | punkt 3 |
| Opcjonalne spięcie `OptionalUser` / `inventory/stock.py` | backend / zespół | punkt 2 i 6 |
| Decyzja o wspólnych kodach błędów (`ai_*` vs `assistant_*`) | zespół | punkt 4 |

Bez bazy (`DATABASE_URL` puste) asystent działa, ale odpowiada tylko z wiedzy ogólnej (`sources: []`).

## 1. Stan scalenia

Moduł `assistant` został już połączony z modułem `identification` i `backend/app/main.py` na branchu `kamil_ai`. Kod w `backend/app/modules/assistant/` pozostaje odizolowany od `backend/app/modules/identification/` (współdzieli jedynie parser DSN `parse_mariadb_url` oraz `app.core.trust`).

## 2. Podpięcie w `main.py` i `router.py` (zaimplementowane na `kamil_ai`)

Podpięcie wykonano wzorem `setup_identification` / `shutdown_identification` w:
- `backend/app/modules/assistant/router.py` (`router`, `setup_assistant`, `shutdown_assistant`, rate limiting `_check_rate_limit`, obsługa `include_inventory` + `X-User`),
- `backend/app/main.py` (`create_app` zachowuje sygnaturę `settings`, `provider`, `catalog` z `FARTEK-API` i dodaje opcjonalne `assistant_settings`, `assistant_knowledge`, `assistant_service`; `lifespan` zamyka zasoby niezależnie w zagnieżdżonym `try/finally`; `_validation_exception_handler` obsługuje `("/api/identification", "/api/assistant")`),
- `backend/tests/assistant/test_assistant_router.py` oraz `backend/tests/assistant/test_assistant_main_integration.py`.

Przy scalaniu `FARTEK-API` do `master` w docelowym `main.py` wystarczy zachować ten krótki blok integracyjny (`setup_assistant`, `shutdown_assistant`, `assistant_router` oraz ścieżkę `/api/assistant` w handlerze `RequestValidationError`).

## 3. Konfiguracja i limity NVIDIA NIM

- **Wspólny klucz = wspólny limit.** Jeśli `VLM_API_KEY` i `LLM_API_KEY` to ten sam klucz `nvapi-...`, oba moduły dzielą limit darmowego konta (ok. 40 zapytań/min wg forum NVIDIA). Oba moduły zamieniają `429` na `503` z `Retry-After`, więc limit nie wywraca backendu. Na demo z większym ruchem lepiej mieć osobne klucze.
- **Thinking w modelach NIM.** Asystent wysyła `chat_template_kwargs: {"enable_thinking": false}` (`LLM_ENABLE_THINKING=false`). Bez tego `nemotron-3.5-super-vl-120b-a12b` odpowiadał dziesiątki sekund albo zużywał `max_tokens` na rozumowanie i zwracał pustą treść. `OpenAICompatibleVLMProvider` dziś tego parametru nie wysyła. Jeśli VLM będzie używał tego modelu na NIM (`docs/vlm/plan.md`, sekcja 5), warto dodać ten sam przełącznik.
- **`.env.example`.** Po scaleniu są w nim obie sekcje: VLM na początku, `ASSISTANT_*` / `LLM_*` na końcu. Git scala je bez konfliktu.
- **Testy.** Katalogi testów nie mają `__init__.py`, więc nazwy plików muszą być unikalne w całym `tests/`. Pliki asystenta mają prefiks `test_assistant_*`, a VLM nie powinien go używać.

## 4. Kody błędów

VLM zwraca `ai_disabled`, `ai_busy`, `ai_upstream_error`, `ai_timeout`, a asystent `assistant_disabled`, `assistant_busy`, `assistant_upstream_error`, `assistant_timeout` (`docs/llm/plan.md`). Format `{"error", "message"}` i kody HTTP są takie same. Ujednolicenie nazw to decyzja zespołu i po stronie asystenta zmienia tylko `errors.py`.

## 5. Przepływ VLM → asystent

Backendowego połączenia między modułami nie ma i nie jest potrzebne. Aplikacja po `/api/identification/identify` może otworzyć czat i wysłać `matched_component_id` / `matched_device_id` z wyniku jako `component_id` / `device_id` w `POST /api/assistant/ask`. Asystent sam pobierze rekord z bazy i dołączy go do kontekstu.

## 6. Warstwa MariaDB (`MariaDBKnowledgeLookup`)

Asystent ma `AssistantKnowledgeLookup` i `InventoryKnowledgeLookup` (`knowledge.py`), zaimplementowane w `backend/app/modules/assistant/mariadb_knowledge.py` jako `MariaDBKnowledgeLookup` na sterowniku `aiomysql` (wzorzec jak `MariaDBCatalogLookup` w `identification/`):

- **Parametry puli:** `autocommit=True`, `pool_recycle=1800`, `connect_timeout=5`, `init_command="SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci"` (uniknięcie błędu `1267 Illegal mix of collations` w MariaDB 11.4 między `utf8mb4_uca1400_ai_ci` a `utf8mb4_unicode_ci`).
- **Tylko odczyt:** zapytania wyłącznie `SELECT`, wszystkie filtrowane `deleted_at IS NULL` oraz z użyciem parametrów `%s`; model nigdy nie generuje SQL.
- **Zaufanie i kolejność:** pobierane jest `trust_points` (mapowane przez `trust_rank` z `app.core.trust`), a wyniki sortowane po `trust_points DESC`.
- **Wyszukiwanie urządzeń po nazwie:** 20 z 50 modeli w bazie nie ma cyfr (np. `PineTime`, `Turris Omnia`). Asystent dopasowuje je, sprawdzając, czy znormalizowana nazwa występuje w pytaniu (`REGEXP_REPLACE(LOWER(kolumna), '[[:space:]_./-]+', '')`).
- **Zapas użytkownika i DIY (`InventoryKnowledgeLookup`):** `resolve_user_id(username)` oraz `get_user_inventory_summary(user_id)` rozwijają zapas użytkownika (`inventory_items` + `device_components`), wyliczają projekty wykonalne w 100% i z brakiem 1–2 części oraz podpowiadają liczbę publicznych posiadaczy (`is_public = TRUE`) i aktywnych ogłoszeń (`listings`). Po scaleniu z `FARTEK-API` można dodatkowo ujednolicić tę część z `backend/app/modules/inventory/stock.py`.
