# Plan rozwoju modułu VLM (identyfikacja komponentów i urządzeń)

Aktualny, obowiązujący plan modułu wizyjnego **VLM** dla aplikacji **Elektroświadomość**, w pełni spójny z `PLAN.md`, `DB.md` oraz bieżącym kodem w `backend/app/modules/identification/`.

---

## 1. Cel i granice modułu

Moduł dostarcza opcjonalnego asystenta wizyjnego rozpoznającego ze zdjęcia:
- **`scan_type = "pcb"`** — płytki drukowane i znajdujące się na nich wartościowe komponenty (układy scalone, mikrokontrolery, regulatory napięcia, tranzystory mocy, dławiki, złącza, przekaźniki, kondensatory itp.),
- **`scan_type = "device"`** — całe urządzenia elektroniczne (producent, model oraz spodziewane lub widoczne podzespoły do odzysku).

### Zasady architektoniczne (zgodne z `PLAN.md` i `DB.md`)
- **Opcjonalność:** domyślnie `IDENTIFICATION_ENABLED=false`; community serwer bez GPU i bez klucza AI musi działać normalnie.
- **Wyłącznie po stronie backendu:** aplikacja mobilna (React Native) nie wykonuje inferencji i nie łączy się bezpośrednio z API modeli.
- **Bezstanowość (zero nowych tabel w MariaDB):** zgodnie z `DB.md` (*„Asystent AI: na razie bez tabel”*), moduł nie wprowadza tabel skanów ani migracji Alembic.
- **Zero zdjęć na serwerze:** przesłane zdjęcie jest walidowane, pozbawiane metadanych EXIF i skalowane **wyłącznie w pamięci** (`BytesIO`); nigdy nie trafia na dysk serwera ani do tabeli `images` w MariaDB. Prywatna historia skanów i zdjęcia użytkownika żyją lokalnie w SQLite telefonu.
- **Human-in-the-loop za darmo:** moduł VLM **nie zapisuje** komponentów ani urządzeń do bazy — zwraca dopasowania i propozycje pól, a użytkownik zatwierdza nowy element zwykłym formularzem dodawania komponentu/urządzenia (co nalicza punkty w `point_events` i zaczyna od `trust_points = 0`, czyli rangi `new`).

---

## 2. Aktualny stan wdrożenia (`backend/app/modules/identification/`)

Rdzeń AI (Etap 1) jest już zaimplementowany w Pythonie 3.12 (`uv`) i zweryfikowany:
- **35/35 testów jednostkowych** (`cd backend && uv run pytest -v`) przechodzi na `httpx.MockTransport` (zero zapytań sieciowych na CI).
- Lokalny model **`qwen3-vl:4b-instruct`** (~3,3 GB) jest pobrany w Ollamie i zweryfikowany smoke testem CLI (`eval_vlm.py` — czas ~6,8 s, poprawny JSON, `ocr_marking`, `bbox`).

> **Ważna uwaga techniczna:** Nie należy używać tagu `qwen3-vl:4b` bez przyrostka `-instruct`. W Ollamie uruchamia on wariant *thinking*, który na `/v1/chat/completions` ignoruje parametry wyłączające rozumowanie, wyczerpuje `max_tokens` w polu `reasoning` i zwraca puste `content`.

### Gotowe pliki
| Plik | Odpowiedzialność |
|---|---|
| `backend/app/modules/identification/config.py` | `IdentificationSettings` (`pydantic-settings`): `identification_enabled=False`, `vlm_model="qwen3-vl:4b-instruct"`, `vlm_max_concurrency=1`, `vlm_queue_timeout_seconds=30.0`, `identification_max_image_px=1280`. |
| `backend/app/modules/identification/image_utils.py` | `prepare_image_bytes()`: walidacja JPEG/PNG/WEBP i limitu MB, `ImageOps.exif_transpose()`, usunięcie EXIF, skalowanie do max `1280 px`, konwersja do JPEG w pamięci. |
| `backend/app/modules/identification/schemas.py` | `VLMScanResult`, `VLMDetectionItem` (nazwy zgodne z `DB.md`: `part_number`, `category`, `device_manufacturer`, `device_model`, `alldatasheet_search_url`, `smd_lookup_url`) oraz `BBox.from_model_output()` (obsługa `{x,y,w,h}`, `[x1,y1,x2,y2]`, skal `0..1` i `0..1000`). |
| `backend/app/modules/identification/ai/base.py` | Protokół `IdentificationProvider` (`analyze_image(image_bytes, scan_type)`, `aclose()`) i wyjątki (`VLMProviderError`, `VLMTimeoutError`, `VLMBusyError`, `VLMResponseParseError`). |
| `backend/app/modules/identification/ai/prompts.py` | `PROMPT_VERSION = "v2"`, lista podpowiedzi `CATEGORY_HINTS`, prompty PL dla `pcb` i `device`, zakaz zmyślania `part_number` i URL-i. |
| `backend/app/modules/identification/ai/vlm_provider.py` | `OpenAICompatibleVLMProvider`: współdzielony `httpx.AsyncClient`, semafor z timeoutem kolejki (`VLMBusyError`), 1 ponowienie przy błędnym JSON, fallback bez `response_format`, czyszczenie `<think>` i bloków markdown. |
| `backend/app/modules/identification/ai/datasheet.py` | Deterministyczne linki wyszukiwania AllDatasheet (po `part_number`) oraz `smdcode.net` (dla krótkich kodów 2–4 znakowych), bez scrapingu. |
| `backend/scripts/eval_vlm.py` | CLI do ewaluacji modeli na zdjęciach z pomiarem czasu. |
| `backend/tests/identification/*` | 5 plików testów (`test_config.py`, `test_image_utils.py`, `test_datasheet.py`, `test_schemas.py`, `test_vlm_provider.py`). |

**Czego jeszcze brakuje:** aplikacji FastAPI (`fastapi`, `python-multipart` w `pyproject.toml`, `main.py`), `catalog.py`, `service.py`, `router.py`, podpięcia pod MariaDB oraz konfiguracji Docker Compose.

---

## 3. Docelowa architektura bezstanowa i kontrakt API

```mermaid
sequenceDiagram
    participant RN as "React Native + SQLite"
    participant API as "FastAPI /api/identification"
    participant VLM as "VLM (Ollama / chmura)"
    participant DB as "MariaDB (tylko odczyt)"

    RN->>API: POST /api/identification/identify (file, scan_type)
    API->>API: prepare_image_bytes() w pamięci (walidacja, strip EXIF, resize)
    API->>VLM: POST /chat/completions (obraz JPEG + prompt v2)
    VLM-->>API: JSON (summary, device, detections)
    API->>DB: CatalogLookup (components, devices, device_components)
    API-->>RN: 200 OK (wynik + matched_component_id + doc_url + known_components)
    RN->>RN: Zapis zdjęcia i wyniku w lokalnym SQLite (offline)
```

### Endpointy
1. **`GET /api/identification/status`**
   - Zwraca m.in. `enabled`, `scan_types: ["pcb", "device"]`, `max_image_mb` (opcjonalnie `provider_type: "local" | "cloud"`).
2. **`POST /api/identification/identify`** (`multipart/form-data`: `file`, `scan_type`)
   - Zwraca `summary`, `prompt_version`, `model`, `device` (`manufacturer`, `model`, `matched_device_id`, `known_components`) oraz listę `detections` z polami dopasowanymi do `DB.md`, `matched_component_id`, `doc_url`, `doc_source` (`manufacturer` \| `alldatasheet` \| `alldatasheet_search` \| `null`), `smd_lookup_url` i opcjonalnym `bbox` (`0..1`).
   - Mapowanie błędów (`{"error": "<kod>", "message": "<komunikat PL>"}`):
     - `413` `image_too_large`
     - `415` `unsupported_image`
     - `422` `validation_error`
     - `503` `ai_disabled` (gdy `IDENTIFICATION_ENABLED=false`)
     - `503` `ai_busy` + nagłówek `Retry-After` (gdy kolejka na semaforze przekroczy `VLM_QUEUE_TIMEOUT_SECONDS`)
     - `502` `ai_upstream_error` (błąd HTTP VLM lub niepoprawny JSON po 2 próbach)
     - `504` `ai_timeout`

---

## 4. Integracja z MariaDB (tylko odczyt — `CatalogLookup`)

```python
class CatalogLookup(Protocol):
    async def find_component(self, part_number: str, manufacturer: str | None) -> ComponentMatch | None: ...
    async def find_device(self, manufacturer: str | None, model: str | None) -> DeviceMatch | None: ...
```

Zasady zgodne z `DB.md`:
- Wszystkie zapytania filtrują `WHERE deleted_at IS NULL`.
- **Komponenty:** dopasowanie po `part_number` (z użyciem indeksu `(part_number, manufacturer)`). Ponieważ `part_number` w `DB.md` nie jest `UNIQUE`, priorytet wyboru to `ORDER BY trust_points DESC, id ASC LIMIT 1`.
- **Dokumentacja (priorytet z `PLAN.md`):**
  1. `components.manufacturer_doc_url` (`doc_source="manufacturer"`),
  2. `components.alldatasheet_url` (`doc_source="alldatasheet"`),
  3. deterministyczny link z `datasheet.py` (`doc_source="alldatasheet_search"`).
- **Urządzenia (`scan_type="device"`):** wyszukanie w `devices` po `(manufacturer, model)`, a przy braku trafienia w `device_trade_names.trade_name`. Po dopasowaniu dołączamy potwierdzoną listę z `device_components` jako `device.known_components`.

---

## 5. Dostawcy VLM i konfiguracja `.env`

| Środowisko | Dostawca / model | Zastosowanie |
|---|---|---|
| **Development / self-hosting z GPU 8 GB** | Ollama: `qwen3-vl:4b-instruct` (albo `:8b-instruct` przy większym VRAM) | Domyślny, prywatny, bez limitów dziennych (`OLLAMA_CONTEXT_LENGTH` skonfigurowany pod obraz 1280 px + odpowiedź). |
| **Ewaluacja / porównanie jakości** | NVIDIA NIM (`https://integrate.api.nvidia.com/v1`), np. `nemotron-3.5-super-vl-120b-a12b` | Porównanie trafności OCR i funkcji układu względem modelu 4B (z poszanowaniem warunków testowych NVIDIA). |
| **Chmura bez własnego GPU** | OpenRouter lub płatny Google Gemini Flash | Produkcja / demo bez lokalnego GPU (w EOG/UE Gemini wymaga płatnego billingu). |

---

## 6. Kolejne etapy wdrożenia

| Etap | Zakres | Warunek ukończenia |
|---|---|---|
| **Etap 2 — Ewaluacja i szlif promptów** | Testy `eval_vlm.py` na 10–20 własnych zdjęciach (`pcb` i `device`) + publicznych zbiorach (FPIC, PCB-Vision); porównanie `qwen3-vl:4b-instruct` vs NVIDIA NIM; weryfikacja `OLLAMA_CONTEXT_LENGTH` i jakości `bbox`. | Zmierzone czasy i trafność odczytu; dopracowany `prompts.py` i lista kategorii. |
| **Etap 3 — Warstwa serwisowa i API FastAPI** | `catalog.py` (protokół + implementacja fake), `service.py`, `router.py` (`GET /status`, `POST /identify`), rejestracja singletona providera i `httpx.AsyncClient` w `lifespan`, testy API (`TestClient`). | Endpointy działają w `/docs`, pełne pokrycie błędów `413/415/422/502/503/504` na mockach. |
| **Etap 4 — Integracja `CatalogLookup` z MariaDB** | Podpięcie zapytań SQL do głównej warstwy DB zespołu (`components`, `devices`, `device_trade_names`, `device_components` z `deleted_at IS NULL`). | Dopasowanie `matched_component_id` i `known_components` działa na testowej MariaDB. |
| **Etap 5 — Docker Compose i self-hosting** | Profil `ai-local` (Ollama) w `docker-compose.yml`, aktualizacja `.env.example` (w tym opcjonalnego fallbacku `VLM_FALLBACK_*`), testy degradacji. | Stack startuje z AI i bez AI; zatrzymana Ollama nie wpływa na resztę systemu. |

---

## 7. Otwarte decyzje do uzgodnienia z zespołem
1. Czy `fastapi` i `python-multipart` dodajemy od razu pod testy `router.py`, czy wpinamy się w gotowy szkielet `main.py` od osoby od backendu?
2. Czy `POST /api/identification/identify` ma wymagać identyfikacji użytkownika (`CurrentUser` / `X-User` z `app.core.deps`)?
3. Docelowa lista wartości `components.category` oraz czy przy wielu trafieniach `part_number` zwracamy 1 najlepszy rekord czy listę kandydatów (i czy dodajemy `part_number_norm` do `db/schema.sql`).
4. Czy wdrażamy opcjonalny fallback dostawcy (`VLM_FALLBACK_*`) oraz flagę `provider_type` w `/status` pod komunikat prywatności w aplikacji mobilnej.
