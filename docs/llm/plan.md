# Plan rozwoju modułu LLM Q&A (NVIDIA NIM API)

Plan wdrożenia opcjonalnego modułu **tekstowego asystenta Q&A (LLM)** dla aplikacji **Elektroświadomość**, opartego o **NVIDIA NIM API** i zaprojektowanego w ścisłej zgodności z `PLAN.md`, `DB.md` oraz wzorcami istniejącego modułu `backend/app/modules/identification/`.

---

## 1. Cel i granice modułu

Moduł umożliwia użytkownikowi zadawanie pytań tekstowych o:
- komponenty elektroniczne (zastosowanie, typowe zamienniki, interpretacja oznaczeń, sprawdzanie dokumentacji),
- urządzenia (co wartościowego można z nich odzyskać, na co uważać przy rozbiórce),
- dopasowanie do własnego zapasu i instrukcji craftowania znajdujących się w bazie Elektroświadomości, w tym **proponowanie projektów DIY z dostępnych części użytkownika** (instrukcje wykonalne w 100%, projekty z brakiem 1–2 elementów oraz propozycje zamienników i adaptacji).

### Zasady architektoniczne (zgodne z `PLAN.md` i `DB.md`)
- **Pełna niezależność od VLM:** osobny moduł `backend/app/modules/assistant/` (nie dotyka `identification/`).
- **Opcjonalność:** domyślnie `ASSISTANT_ENABLED=false`; awaria, brak klucza NVIDIA API czy limit `429` nie mogą wpływać na żadną inną funkcję backendu.
- **Prosty stos (bez overengineeringu):** Python 3.12 (`uv`), FastAPI, `httpx.AsyncClient` i istniejąca **MariaDB**. Świadomie **nie wprowadzamy** PostgreSQL, `pgvector`, RAG na embeddingach, Redisa ani Celery.
- **Bezstanowość w MariaDB na MVP:** zgodnie z `DB.md` (*„Asystent AI: na razie bez tabel”*) nie dodajemy nowych tabel rozmów. Ewentualną krótką historię rozmowy (ostatnie N tur z twardym limitem znaków) może przekazywać klient w żądaniu.
- **Tylko odczyt z bazy przez zdefiniowany interfejs:** model nie generuje surowego SQL i nie wykonuje żadnych operacji zapisu do bazy danych.

---

## 2. Integracja z NVIDIA NIM API

NVIDIA NIM udostępnia standardowy endpoint **OpenAI-compatible**:
- Bazowy URL: `https://integrate.api.nvidia.com/v1` (`/chat/completions`).
- Klucz API: wyłącznie w `.env` (`LLM_API_KEY`), nigdy w repozytorium ani po stronie aplikacji mobilnej.
- Dzięki wspólnemu formatowi OpenAI-compatible przełączenie dostawcy (NVIDIA NIM / lokalna Ollama / OpenRouter) sprowadza się do zmiany 3 zmiennych w `.env`.

### Wymagana obsługa specyfiki modeli NVIDIA NIM
- Czyszczenie ewentualnych bloków `<think>...</think>` zanim odpowiedź trafi do użytkownika końcowego.
- Jawna obsługa typowych kodów błędów NIM:
  - `429 Too Many Requests` -> mapowanie na `503 ai_busy` z przekazaniem `Retry-After`,
  - `410 Gone` (wycofany model w katalogu NIM) -> czytelny błąd `502 ai_upstream_error` + log dla administratora,
  - błędy `5xx` -> `502 ai_upstream_error`,
  - przekroczenie timeoutu -> `504 ai_timeout`.
- Ochrona równoległości przez `asyncio.Semaphore(llm_max_concurrency)` z limitem czasu oczekiwania `llm_queue_timeout_seconds` (wzorem `vlm_provider.py`).

### Zmienne środowiskowe (`.env`)
| Zmienna | Domyślnie | Opis |
|---|---|---|
| `ASSISTANT_ENABLED` | `false` | Główny wyłącznik modułu LLM Q&A. |
| `LLM_PROVIDER` | `openai_compatible` | Typ klienta. |
| `LLM_BASE_URL` | `https://integrate.api.nvidia.com/v1` | Endpoint OpenAI-compatible (NVIDIA NIM lub lokalna Ollama). |
| `LLM_API_KEY` | `""` | Klucz API NVIDIA NIM (wymagany tylko gdy `ASSISTANT_ENABLED=true`). |
| `LLM_MODEL` | *(do wyboru z katalogu NIM)* | Identyfikator modelu tekstowego na NIM. |
| `LLM_TIMEOUT_SECONDS` | `45.0` | Timeout pojedynczego zapytania do LLM. |
| `LLM_MAX_CONCURRENCY` | `2` | Limit równoległych wywołań z backendu. |
| `LLM_QUEUE_TIMEOUT_SECONDS` | `15.0` | Maksymalny czas oczekiwania na semafor przed `503`. |
| `LLM_TEMPERATURE` | `0.2` | Niska temperatura dla rzeczowych odpowiedzi technicznych. |
| `LLM_MAX_TOKENS` | `1200` | Limit długości odpowiedzi. |

---

## 3. Docelowa struktura modułu w backendzie

```text
backend/app/modules/assistant/
├── __init__.py
├── config.py          # AssistantSettings (pydantic-settings)
├── schemas.py         # AskRequest, AskResponse, SourceRef, StatusResponse
├── knowledge.py       # Protocol AssistantKnowledgeLookup + fake do testów + impl. MariaDB
├── service.py         # Orkiestracja: walidacja -> lookup kontekstu -> LLM -> źródła/ostrzeżenia
├── router.py          # GET /api/assistant/status, POST /api/assistant/ask
└── ai/
    ├── __init__.py
    ├── base.py        # Protocol LLMProvider + wyjątki domenowe
    ├── prompts.py     # Prompt systemowy PL, zasady bezpieczeństwa i anty-halucynacyjne
    └── llm_provider.py# Klient OpenAI-compatible na współdzielonym httpx.AsyncClient
```

Dodatkowo:
- `backend/scripts/eval_llm.py` — prosty skrypt CLI do testowania pytań bezpośrednio na NVIDIA NIM API (czas odpowiedzi, obsługa błędów, zużycie tokenów).
- `backend/tests/assistant/` — testy jednostkowe i API na `httpx.MockTransport` i fake `AssistantKnowledgeLookup` (**zero realnych wywołań API na CI**).

---

## 4. Integracja z MariaDB (tylko odczyt z `DB.md`)

Moduł korzysta wyłącznie z abstrakcji tylko do odczytu (`AssistantKnowledgeLookup`), bez własnych tabel i bez surowego SQL od modelu:
- **`components`** (`WHERE deleted_at IS NULL`) — wyszukiwanie po `part_number`, `name`, `category`; pobieranie `manufacturer_doc_url`, `alldatasheet_url` oraz `trust_points` (ranga zaufania z `app.core.trust`).
- **`devices` + `device_trade_names` + `device_components`** (`WHERE deleted_at IS NULL`) — wyszukiwanie urządzeń i znanych podzespołów w środku (z `trust_points`).
- **`instructions` + `instruction_components`** (`WHERE deleted_at IS NULL`) — podpowiadanie instrukcji craftowania powiązanych z elementami.
- **`inventory_items`** (opcjonalnie) — odczyt zapasu **wyłącznie bieżącego użytkownika**, gdzie `user_id` pochodzi ze wspólnej zależności FastAPI `CurrentUser` / `OptionalUser` w `app.core.deps` (w MVP nagłówek `X-User`, później docelowe logowanie; nigdy z treści pytania użytkownika ani z parametru wygenerowanego przez model).

### Proponowanie projektów DIY z dostępnych części użytkownika (Priorytet #1)

Kluczowa funkcja asystenta łącząca **deterministyczne dopasowanie SQL** z **rozumowaniem LLM** (bez halucynowania stanu magazynu przez model):
1. **Rozwinięcie zapasu użytkownika (SQL — reużycie `inventory/stock.py`):**
   - Pobierane są pozycje `inventory_items` dla `user_id` z `CurrentUser` / `OptionalUser` w `app.core.deps` (z uwzględnieniem prywatnych wpisów `is_public = FALSE` wyłącznie dla właściciela; brak dostępu do prywatnych zapasów innych użytkowników).
   - Urządzenia znajdujące się w zapasie użytkownika rozwijane są przez `device_components` z wykorzystaniem gotowego modułu `backend/app/modules/inventory/stock.py` (`USER_STOCK_CTE`, `REQUIREMENTS_CTE`, `user_stock()`, `public_holders()`) oraz logiki `/api/inventory/buildable` i `/api/instructions/{id}/missing`.
2. **Dopasowanie do instrukcji z bazy (`instructions` + `instruction_components`):**
   - **Wykonalne w 100%:** wszystkie wymagane komponenty znajdują się w zapasie (lub w posiadanych urządzeniach do rozbiórki).
   - **Prawie wykonalne (brak 1–2 elementów):** lista brakujących części wraz z opcją podpowiedzi publicznych zapasów (`public_holders()`, tylko `is_public = TRUE`) i aktywnych ogłoszeń (`listings` typu `give`/`sell`/`trade`), lub wskazaniem zamienników.
3. **Warstwa LLM:**
   - Tłumaczy, jak zaadaptować instrukcję przy drobnych brakach (np. bezpieczne zamienniki o zbliżonych parametrach), wskazuje priorytet kroków i ostrzeżenia bezpieczeństwa (wysokie napięcie, kondensatory, Li-Ion).
   - Jeśli w bazie brak gotowej instrukcji dla danej kombinacji części, proponuje **dodatkowe pomysły DIY**, wyraźnie odróżniając instrukcje potwierdzone w bazie Elektroświadomości (`sources`) od autorskich propozycji modelu.

---

## 5. Kontrakt API i reguły bezpieczeństwa odpowiedzi

### Endpointy
1. **`GET /api/assistant/status`**
   - Zwraca `{"enabled": bool, "provider_type": "cloud" | "local", "max_question_chars": int}`.
2. **`POST /api/assistant/ask`**
   - Wejście: `question` (walidacja długości), opcjonalnie `component_id` / `device_id` (kontekst z bieżącego ekranu aplikacji) oraz opcjonalnie ograniczona lista ostatnich wiadomości `history`.
   - Wyjście:
     - `answer` (czytelna odpowiedź po polsku, oczyszczona z `<think>`),
     - `sources` (lista rekordów z bazy Elektroświadomości użytych w odpowiedzi: `type`, `id`, `title`, `url`),
     - `warnings` (deterministycznie i/lub kontekstowo wykrywane ostrzeżenia bezpieczeństwa),
     - `model` (użyty model).
   - Błędy (`{"error": ..., "message": ...}`): `422` (`validation_error`), `503` (`assistant_disabled` / `assistant_busy` z `Retry-After`), `502` (`assistant_upstream_error`), `504` (`assistant_timeout`).

### Reguły bezpieczeństwa i wiarygodności
- **Rozróżnienie źródeł:** prompt wymusza wyraźne oddzielenie danych z bazy Elektroświadomości od ogólnej wiedzy modelu oraz zakaz zmyślania dokładnych parametrów katalogowych i adresów URL.
- **Ostrzeżenia wysokiego ryzyka:** przy tematach związanych z napięciem sieciowym (230 V), kondensatorami wysokonapięciowymi, akumulatorami Li-ion/Li-Po, zasilaczami impulsowymi i dużymi prądami backend dołącza wyraźne ostrzeżenie bezpieczeństwa.
- **Ochrona przed prompt injection:** opisy z bazy (np. `instructions.content`, `components.description`) przekazywane są do modelu wyraźnie oddzielone jako **dane referencyjne**, a nie instrukcje systemowe.

---

## 6. Etapy wdrożenia

| Etap | Zakres | Warunek ukończenia |
|---|---|---|
| **Etap 1 — Rdzeń LLM + CLI + testy jednostkowe** | `config.py`, `schemas.py`, `ai/base.py`, `ai/prompts.py`, `ai/llm_provider.py`, `scripts/eval_llm.py`, testy na `httpx.MockTransport`. | Wszystkie testy przechodzą na mockach; `eval_llm.py` działa na prawdziwym kluczu NVIDIA NIM. |
| **Etap 2 — Warstwa serwisowa i endpointy API** | `knowledge.py` (`Protocol` + fake), `service.py` (ekstrakcja słów kluczowych/MPN + ostrzeżenia bezpieczeństwa), `router.py` (`/status`, `/ask`), testy API `TestClient`. | Endpointy działają w `/docs`, wyłączony moduł zwraca `503`, a błędy `429`/`410`/`5xx`/timeout są obsłużone. |
| **Etap 3 — Integracja `AssistantKnowledgeLookup` z MariaDB** | Podpięcie zapytań read-only pod warstwę DB zespołu (`components`, `devices`, `instructions`, opcjonalnie `inventory_items` po `user_id` z auth). | Pytania o elementy z bazy zwracają realne rekordy w `sources` i linki dokumentacji. |
| **Etap 4 — Konfiguracja Docker Compose i testy degradacji** | Dodanie zmiennych `ASSISTANT_*` / `LLM_*` do `.env.example` i dokumentacji uruchomienia; weryfikacja pracy serwera bez klucza API. | Reszta aplikacji działa w 100% niezależnie przy wyłączonym lub niedostępnym NIM. |
| **Etap 5 — Proponowanie projektów DIY z zapasu użytkownika** | Tryb/endpoint z `CurrentUser` / `OptionalUser` (`app.core.deps`, w MVP `X-User`), reużycie `inventory/stock.py` (`USER_STOCK_CTE`, `REQUIREMENTS_CTE`, `public_holders()`) i logiki `/inventory/buildable` + `/instructions/{id}/missing`, podział na projekty 100% i brak 1–2 części, podpowiedzi zamienników i adaptacji przez LLM, testy prywatności (`is_public`). | Użytkownik dostaje listę projektów wykonalnych ze swojego zapasu (z poszanowaniem `is_public`) oraz propozycje zamienników, z wyraźnym rozróżnieniem rekordów DB i sugestii LLM. |

---

## 7. Otwarte decyzje do uzgodnienia przed implementacją
1. **Docelowy model w katalogu NVIDIA NIM:** wybór konkretnego modelu tekstowego (np. Llama / Qwen / Nemotron / Mistral dostępny na koncie NIM) i weryfikacja warunków licencyjnych na demo.
2. **Tryb rozmowy na MVP:** pojedyncze pytanie (`single-turn` + opcjonalne `component_id`/`device_id`) czy krótka historia przekazywana przez aplikację mobilną w każdym żądaniu?
3. **Sposób przekazywania wiedzy z bazy:** na MVP lekki pre-lookup w backendzie (wyszukanie po MPN/nazwach z pytania + kontekst wybranego ID) czy prosty *function calling* read-only (2–3 narzędzia jak `search_components`, `get_device_details`)?
4. **Autoryzacja:** czy `POST /api/assistant/ask` wymaga zalogowanego użytkownika (ochrona limitów klucza NVIDIA NIM)?
