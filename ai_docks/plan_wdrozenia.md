# Plan wdrożenia modułu identyfikacji komponentów (VLM)

Dokument jest głównym planem wdrożenia opcjonalnego modułu **Identyfikacja komponentów i urządzeń** dla aplikacji **Elektroświadomość**, zgodnym z założeniami projektu opisanymi w `PLAN.md`.

---

## 1. Cel i granice odpowiedzialności modułu

Moduł dostarcza opcjonalnego asystenta wizyjnego opartego na modelu VLM (Vision-Language Model), działającego w architekturze **VLM-first** ze startem na lokalnym modelu **`qwen3-vl:4b-instruct`** (Ollama, 8 GB VRAM, wariant bez trybu *thinking*) i wymiennym endpointem OpenAI-compatible (`/v1/chat/completions`).

### Co moduł robi
- Przyjmuje zdjęcie płytki PCB (`scan_type=pcb`) lub całego urządzenia (`scan_type=device`) przesłane z aplikacji mobilnej.
- Wykrywa komponenty elektroniczne (lub identyfikuje urządzenie oraz potencjalnie wartościowe podzespoły do odzysku).
- Odczytuje widoczne oznaczenia (OCR bezpośrednio przez VLM), określa typ, prawdopodobną funkcję, producenta i numer katalogowy (MPN), opcjonalnie podając znormalizowane ramki `bbox` (`0..1`) oraz poziom pewności (`0.00..1.00`).
- Dopasowuje wykryty `mpn` (`part_number`) do lokalnej tabeli `components` (priorytet dokumentacji producenta z `manufacturer_doc_url`) lub generuje deterministyczny link wyszukiwania na AllDatasheet (`alldatasheet_url`, bez scrapowania i bez pobierania PDF-ów) oraz pomocniczo link do bazy kodów SMD dla krótkich oznaczeń. W trybie `device` dodatkowo sprawdza `devices` / `device_trade_names` / `device_components`.
- Umożliwia użytkownikowi weryfikację, korektę oraz świadome zatwierdzenie komponentu do wspólnej bazy `components`.

### Czego moduł **nie** robi
- Nie wykonuje inferencji AI na telefonie.
- Nie przechowuje zdjęć użytkowników w bazie danych (nie zaśmieca tabeli `images` w MariaDB) ani w trwałym magazynie plików serwera.
- Nie modyfikuje automatycznie wspólnej bazy `components` bez zatwierdzenia przez użytkownika (zasada *human-in-the-loop*).
- Nie wycenia komponentów, nie testuje ich sprawności i nie publikuje automatycznie ofert na markecie.
- Nie blokuje działania pozostałych funkcji aplikacji (marketu, mapy, społeczności, instrukcji, własnego zapasu), gdy usługa AI jest wyłączona lub niedostępna.

---

## 2. Podsumowanie podjętych decyzji projektowych

| Obszar | Podjęta decyzja | Uzasadnienie |
|---|---|---|
| **1. Strategia AI** | **VLM-first**, start na **`qwen3-vl:4b-instruct`** w Ollama (8 GB VRAM) | Jedno wywołanie VLM (wariant `-instruct` bez *thinking*) zastępuje ciężki pipeline YOLO + OCR + VLM; interfejs OpenAI-compatible pozwala bez zmian w kodzie przełączyć model na Colab lub chmurę. |
| **2. Dostawca VLM** | Jeden adapter HTTP OpenAI-compatible sterowany `.env` | Prosty kod, zero zależności od zamkniętych SDK; łatwy self-hosting bez GPU (API zewnętrzne) lub z GPU (Ollama / vLLM). |
| **3. Zakres rozpoznawania** | Jeden moduł z parametrem `scan_type`: `pcb` \| `device` | Spójne z `PLAN.md` (rozpoznawanie zarówno płytek PCB, jak i całych urządzeń oraz wartościowych komponentów w nich). |
| **4. Asynchroniczność** | `FastAPI BackgroundTasks` + `httpx.AsyncClient` + `asyncio.Semaphore` | Brak dodatkowych brokerów (Redis/RabbitMQ/Celery); recovery zawieszonych zadań `processing -> failed` przy starcie backendu. |
| **5. Model danych MariaDB** | **2 tabele** modułu: `identification_scans`, `identification_detections` | Skrypt SQL `db/02_identification.sql` (`InnoDB`, `utf8mb4`, `BIGINT UNSIGNED AUTO_INCREMENT`, bez migracji — zgodnie z `DB.md`); integracja z `users`, `components`, `devices`/`device_components` i `point_events`. |
| **6. Podział danych** | Główna MariaDB (w tym `inventory_items`), lokalny SQLite na telefonie | Zdjęcia ze skanów AI i prywatna historia skanów żyją w lokalnym SQLite na telefonie (offline), natomiast zapas (`inventory_items`) i wspólny katalog (`components`, `devices`) są w MariaDB. |
| **7. UI/UX na telefonie** | Podgląd z numerowanymi ramkami `bbox` + lista kart + `theme.ts` | Czytelność na małym ekranie (bez nakładania długich opisów na zdjęcie), dwukierunkowe podświetlanie oraz łatwe stylowanie w jednym pliku tokenów. |
| **8. Prywatność i retencja** | Brak zdjęć na serwerze; TTL 30 dni dla metadanych w MariaDB | Zdjęcie trafia wyłącznie do pliku tymczasowego na czas jednej inferencji i jest natychmiast usuwane w `finally:`; metadane skanów w MariaDB wygasają po 30 dniach bez naruszania `components`. |

---

## 3. Architektura i przepływ danych

```mermaid
sequenceDiagram
    participant RN as "React Native + lokalny SQLite"
    participant API as "FastAPI (moduł identification)"
    participant VLM as "VLM (Ollama / Colab / Chmura)"
    participant DB as "MariaDB (główna baza)"

    RN->>RN: Zapisz zdjęcie lokalnie w pamięci aplikacji i w SQLite
    RN->>API: POST /api/identification/scans (skompresowane zdjęcie + scan_type)
    API->>DB: Utwórz identification_scans (status=queued)
    API-->>RN: 202 Accepted (scan_id, status=queued)

    API->>API: BackgroundTask + Semaphore: plik tymczasowy + strip EXIF + resize
    API->>DB: Zmień status na processing
    API->>VLM: POST /v1/chat/completions (obraz JPEG + prompt JSON)
    VLM-->>API: Ustrukturyzowana odpowiedź JSON (summary + detections)
    API->>API: finally: usuń plik tymczasowy natychmiast z dysku

    API->>DB: Dopasuj MPN w components + wygeneruj link AllDatasheet
    API->>DB: Zapisz identification_detections i ustaw status=completed

    RN->>API: GET /api/identification/scans/{id} (polling)
    API-->>RN: Wynik analizy (summary + lista detekcji)
    RN->>RN: Zapisz wynik w lokalnym SQLite przy zdjęciu (dostępne offline)

    RN->>API: POST /api/identification/detections/{id}/confirm
    API->>DB: Powiąż z istniejącym lub utwórz nowy rekord w components
```

---

## 4. Docelowa struktura modułu w backendzie

```text
backend/app/modules/identification/
├── __init__.py
├── config.py          # Ustawienia modułu z .env (ENABLED, VLM_*, limity, TTL)
├── schemas.py         # Modele Pydantic v2 (API + kontrakt JSON z VLM)
├── image_utils.py     # Walidacja MIME/rozmiaru, strip EXIF, resize, obsługa tmp
├── models.py          # Modele SQLAlchemy (identification_scans, identification_detections)
├── repository.py      # Operacje CRUD i zapytania do MariaDB
├── service.py         # Orkiestracja skanowania, BackgroundTasks, Semaphore, TTL, confirm
├── router.py          # Endpointy REST API (/api/identification/*)
└── ai/
    ├── __init__.py
    ├── base.py          # Interfejs (Protocol) IdentificationProvider
    ├── prompts.py       # Wersjonowane prompty dla trybów pcb i device
    ├── vlm_provider.py  # Adapter OpenAI-compatible (Ollama, vLLM, Gemini, OpenRouter)
    └── datasheet.py     # Deterministyczne linki AllDatasheet i smdcode.net
```

---

## 5. Zestawienie modeli VLM i platform uruchomieniowych

Backend komunikuje się z modelem przez jeden standardowy endpoint **OpenAI-compatible `/v1/chat/completions`**, więc zmiana środowiska sprowadza się do zmiany 3 zmiennych w `.env` (`VLM_BASE_URL`, `VLM_API_KEY`, `VLM_MODEL`).

| Środowisko | Polecany model | Parametry / uwagi | Zastosowanie |
|---|---|---|---|
| **Lokalnie (8 GB VRAM, Ollama)** | **`qwen3-vl:4b-instruct`** (~3,3 GB) | `num_ctx=4096`, `temperature=0.1`, resize obrazu max `1280 px`, `VLM_MAX_CONCURRENCY=1`. Wariant `-instruct` wyłącza tryb *thinking* (alternatywnie `qwen3-vl:8b-instruct` przy mniejszym obrazie). | Domyślny development i prywatny self-hosting bez zewnętrznych kosztów. |
| **Google Colab (kredyty GPU)** | **`Qwen/Qwen3-VL-32B-Instruct`** (4-bit/AWQ na L4 24 GB / A100) lub `8B` (T4 16 GB) | Serwowanie przez `vLLM` lub `Ollama` + tunel `cloudflared`. Sesja wygasa po bezczynności. | Benchmarki jakości promptów, ewaluacja na większych zdjęciach i demo. |
| **Chmura (OpenRouter / Google Gemini)** | **Gemini 2.5 Flash** lub **Qwen-VL** przez OpenRouter | Bardzo szybka odpowiedź (2–5 s) i najlepszy OCR drobnych napisów. **Uwaga:** darmowy tier Google AI Studio nie jest przeznaczony do produkcji w EOG/UE (wymaga płatnego billingu). | Produkcja bez własnego GPU i szybkie testy porównawcze. |

---

## 6. Harmonogram etapów wdrożenia

| Etap | Dokument | Zakres | Zależności |
|---|---|---|---|
| **Etap 1** | [Etap 1 — Rdzeń AI i ewaluacja lokalna (`qwen3-vl:4b-instruct`)](./etap_1_ai_core.md) | `config.py`, `schemas.py`, `image_utils.py`, `ai/*`, testy jednostkowe, skrypt CLI i zbiór walidacyjny. | **Brak** — gotowe na branchu `kamil_ai`. |
| **Etap 2** | [Etap 2 — Backend FastAPI i integracja z MariaDB](./etap_2_backend_db.md) | Skrypt `db/02_identification.sql`, modele ORM/warstwa DB, `repository.py`, `service.py`, `router.py`, TTL 30 dni, testy API. | Zależy od Etapu 1; schemat bazy z `DB.md` już ustalony (do zgrania driver/ORM i JWT w FastAPI). |
| **Etap 3** | [Etap 3 — Frontend React Native i lokalny SQLite](./etap_3_frontend_rn.md) | Lokalne tabele SQLite na telefonie, ekran skanowania, `ScanImageOverlay`, `DetectionCard`, `theme.ts`, przepływ `confirm`. | Zależy od Etapu 2 (kontrakt REST API) oraz szkieletu aplikacji RN. |
| **Etap 4** | [Etap 4 — Docker Compose, self-hosting i przyszła rozbudowa](./etap_4_docker_selfhosting.md) | Profile `.env` / Compose (wyłączony, Ollama, Colab, chmura), testy degradacji, opcjonalna ścieżka rozbudowy. | Zależy od Etapów 1–3 i głównego `docker-compose.yml` projektu. |

---

## 7. Globalna checklista ukończenia (Definition of Done)

- [ ] Moduł działa lokalnie na `qwen3-vl:4b-instruct` w limicie 8 GB VRAM bez błędów OOM.
- [ ] Zdjęcia skanów nigdy nie zostają w MariaDB (w tym w tabeli `images`) ani w trwałym storage serwera (usuwane w `finally:` oraz przy starcie).
- [ ] Metadane skanów starsze niż 30 dni są automatycznie usuwane bez naruszania zatwierdzonych rekordów w `components`.
- [ ] Wyłączenie modułu (`IDENTIFICATION_ENABLED=false`) lub awaria usługi VLM nie wpływa na żadną inną funkcję aplikacji.
- [ ] W aplikacji mobilnej historia skanów i zdjęcia użytkownika są dostępne lokalnie w trybie offline.
- [ ] Testy jednostkowe i integracyjne przechodzą na CI bez wywoływania płatnych API (mockowany provider VLM).
