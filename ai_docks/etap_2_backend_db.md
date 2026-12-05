# Etap 2 — Backend FastAPI i integracja z MariaDB

Powrót do indeksu: [Plan wdrożenia](./plan_wdrozenia.md) | Poprzedni: [Etap 1](./etap_1_ai_core.md)

---

## 1. Cel etapu

Wpięcie gotowego rdzenia AI z [Etapu 1](./etap_1_ai_core.md) w backend FastAPI i główną bazę **MariaDB** (zgodną z `DB.md`), przy zachowaniu pełnej izolacji modułu, braku trwałego przechowywania zdjęć na serwerze oraz automatycznej 30-dniowej retencji metadanych skanów.

---

## 2. Zależności i konwencje wspólne z `DB.md`

Schemat głównej bazy danych jest już zdefiniowany w `DB.md`. Do uzgodnienia przed kodowaniem warstwy DB pozostają wyłącznie kwestie aplikacyjne FastAPI:
- [x] **Konwencja bazy:** MariaDB (`InnoDB`, `utf8mb4`), klucze główne **`BIGINT UNSIGNED AUTO_INCREMENT`**, `snake_case`, `DATETIME`.
- [x] **Sposób tworzenia tabel:** **bez migracji Alembic** — cały schemat tworzy się z plików SQL montowanych do `/docker-entrypoint-initdb.d/`. Dla opcjonalnego modułu przygotujemy osobny skrypt **`db/02_identification.sql`** wykonywany po głównym `db/schema.sql`.
- [x] **Wspólne tabele:** `users`, `components`, `devices`, `device_trade_names`, `device_components`, `point_events` (z miękkim usuwaniem `deleted_at` tam, gdzie występuje w `DB.md`).
- [ ] **Stack dostępu do DB w FastAPI:** wybór zespołu (np. SQLAlchemy 2.0 async z `aiomysql`/`asyncmy` lub `pymysql` / czyste zapytania).
- [ ] **Autoryzacja FastAPI:** zależność `get_current_user` z JWT dostarczająca `users.id` (wymagane przez `components.created_by`, `devices.created_by` i `point_events.user_id`).

---

## 3. Model danych MariaDB (2 tabele modułu — `db/02_identification.sql`)

Zamiast 5 tabel z pierwotnej notatki stosujemy uproszczony schemat 2 tabel powiązanych ze wspólną bazą. **Zdjęcia ze skanów AI nie są zapisywane w MariaDB** (ani w tych tabelach, ani w tabeli `images` z `DB.md`) — po inferencji są natychmiast usuwane z `/tmp` i żyją wyłącznie na telefonie użytkownika.

### 3.1. Tabela `identification_scans`
| Kolumna | Typ (MariaDB) | Ograniczenia / uwagi |
|---|---|---|
| `id` | `BIGINT UNSIGNED` | `PRIMARY KEY AUTO_INCREMENT` |
| `user_id` | `BIGINT UNSIGNED` | `NULL`, `FOREIGN KEY REFERENCES users(id) ON DELETE SET NULL` |
| `scan_type` | `VARCHAR(16)` | `NOT NULL` (`pcb` \| `device`) |
| `status` | `VARCHAR(16)` | `NOT NULL`, indeks (`queued` \| `processing` \| `completed` \| `failed`) |
| `provider` | `VARCHAR(64)` | `NOT NULL` (np. `openai_compatible`) |
| `model_name` | `VARCHAR(128)` | `NOT NULL` (np. `qwen3-vl:4b-instruct`) |
| `summary` | `TEXT` | `NULL` (opis płytki/urządzenia z VLM) |
| `detected_device_name` | `VARCHAR(255)` | `NULL` |
| `matched_device_id` | `BIGINT UNSIGNED` | `NULL`, `FOREIGN KEY REFERENCES devices(id) ON DELETE SET NULL` |
| `confirmed_device_id` | `BIGINT UNSIGNED` | `NULL`, `FOREIGN KEY REFERENCES devices(id) ON DELETE SET NULL` |
| `error_message` | `VARCHAR(512)` | `NULL` (bezpieczny komunikat błędu) |
| `created_at` | `DATETIME` | `NOT NULL`, indeks (pod retencję 30 dni) |
| `completed_at` | `DATETIME` | `NULL` |

### 3.2. Tabela `identification_detections`
| Kolumna | Typ (MariaDB) | Ograniczenia / uwagi |
|---|---|---|
| `id` | `BIGINT UNSIGNED` | `PRIMARY KEY AUTO_INCREMENT` |
| `scan_id` | `BIGINT UNSIGNED` | `NOT NULL`, `FOREIGN KEY REFERENCES identification_scans(id) ON DELETE CASCADE`, indeks |
| `component_type` | `VARCHAR(100)` | `NOT NULL` (odpowiada `components.category`) |
| `name` | `VARCHAR(255)` | `NOT NULL` |
| `manufacturer` | `VARCHAR(255)` | `NULL` (zgodnie z `components.manufacturer`) |
| `mpn` | `VARCHAR(100)` | `NULL`, indeks (odpowiada `components.part_number`) |
| `package_type` | `VARCHAR(64)` | `NULL` |
| `ocr_marking` | `VARCHAR(128)` | `NULL` |
| `function_description` | `TEXT` | `NOT NULL` |
| `reusability_note` | `TEXT` | `NULL` |
| `confidence` | `DECIMAL(3,2)` | `NOT NULL` (`0.00..1.00`) |
| `bbox_json` | `JSON` | `NULL` (`{"x": ..., "y": ..., "w": ..., "h": ...}`) |
| `matched_component_id` | `BIGINT UNSIGNED` | `NULL`, `FOREIGN KEY REFERENCES components(id) ON DELETE SET NULL` |
| `manufacturer_doc_url` | `VARCHAR(2048)` | `NULL` (kopiowane z dopasowanego rekordu `components`, jeśli istnieje) |
| `alldatasheet_url` | `VARCHAR(2048)` | `NULL` (z `components` albo deterministyczny link z `datasheet.py`) |
| `smd_lookup_url` | `VARCHAR(512)` | `NULL` (pomocniczo dla krótkich kodów SMD 2–4 znaki) |
| `review_status` | `VARCHAR(16)` | `NOT NULL`, domyślnie `pending` (`pending` \| `confirmed` \| `corrected` \| `rejected`) |
| `confirmed_component_id` | `BIGINT UNSIGNED` | `NULL`, `FOREIGN KEY REFERENCES components(id) ON DELETE SET NULL` |
| `created_at` | `DATETIME` | `NOT NULL` |
| `reviewed_at` | `DATETIME` | `NULL` |

> **Ważna gwarancja spójności:** `ON DELETE SET NULL` na relacjach do `components` i `devices` oraz `ON DELETE CASCADE` wyłącznie między `identification_scans` i `identification_detections` sprawiają, że automatyczne czyszczenie starych skanów po 30 dniach **nigdy nie usunie** komponentu ani urządzenia zatwierdzonego we wspólnej bazie.

---

## 4. Kontrakt REST API modułu (`/api/identification`)

Wszystkie endpointy poza `/status` zwracają `503 Service Unavailable` z czytelnym komunikatem JSON, gdy `IDENTIFICATION_ENABLED=false`.

| Metoda | Endpoint | Cel | Kody odpowiedzi |
|---|---|---|---|
| `GET` | `/api/identification/status` | Informacja dla aplikacji mobilnej, czy moduł AI jest aktywny oraz jakie są limity (`max_file_size_mb`, `supported_scan_types`). | `200` |
| `POST` | `/api/identification/scans` | Upload pliku zdjęcia (`multipart/form-data`: `file`, `scan_type`). Walidacja, zapis tylko do pliku tymczasowego, utworzenie skanu `queued`, zlecenie `BackgroundTask`. | `202`, `413` (za duży plik), `415` (zły format), `503` (wyłączony) |
| `GET` | `/api/identification/scans/{scan_id}` | Pobranie statusu (`queued` \| `processing` \| `completed` \| `failed`), podsumowania oraz listy wykrytych komponentów (i ew. `matched_device_id`). Sprawdzenie własności (`user_id`). | `200`, `403`, `404` |
| `DELETE` | `/api/identification/scans/{scan_id}` | Ręczne usunięcie metadanych skanu przez użytkownika przed upływem 30 dni. | `204`, `403`, `404` |
| `PATCH` | `/api/identification/detections/{detection_id}` | Korekta pól (`name`, `manufacturer`, `mpn`, `component_type`, `package_type`) lub odrzucenie (`review_status="rejected"`). | `200`, `403`, `404`, `422` |
| `POST` | `/api/identification/detections/{detection_id}/confirm` | Zatwierdzenie detekcji i powiązanie z `components`: albo podpięcie pod `existing_component_id`, albo utworzenie nowego komponentu (wymaga zalogowanego użytkownika; nalicza punkty w `point_events`). | `200`, `401`, `403`, `404`, `409` (konflikt `part_number`), `422` |

### Przykładowa odpowiedź `GET /api/identification/scans/{scan_id}`
```json
{
  "id": 42,
  "scan_type": "pcb",
  "status": "completed",
  "model_name": "qwen3-vl:4b-instruct",
  "summary": "Płytka zasilacza impulsowego z regulatorem napięcia i mikrokontrolerem.",
  "detected_device_name": null,
  "matched_device_id": null,
  "confirmed_device_id": null,
  "error_message": null,
  "created_at": "2026-12-05T12:30:00Z",
  "completed_at": "2026-12-05T12:30:06Z",
  "detections": [
    {
      "id": 101,
      "component_type": "regulator_napiecia",
      "name": "Regulator napięcia 3.3V AMS1117-3.3",
      "manufacturer": "AMS",
      "mpn": "AMS1117-3.3",
      "package_type": "SOT-223",
      "ocr_marking": "AMS1117 3.3",
      "function_description": "Liniowy stabilizator napięcia 3.3V dla logiki płytki.",
      "reusability_note": "Popularny i przydatny do projektów 3.3V.",
      "confidence": 0.91,
      "bbox": {"x": 0.42, "y": 0.31, "w": 0.14, "h": 0.11},
      "matched_component_id": 17,
      "manufacturer_doc_url": null,
      "alldatasheet_url": "https://www.alldatasheet.com/view.jsp?Searchword=AMS1117-3.3",
      "smd_lookup_url": null,
      "review_status": "pending",
      "confirmed_component_id": null
    }
  ]
}
```

---

## 5. Mechanika `service.py`, `repository.py` i `router.py`

### 5.1. Przetwarzanie bez przechowywania zdjęć i dopasowanie do `DB.md`
1. `POST /scans` waliduje plik (rozmiar + nagłówek obrazu), usuwa EXIF, skaluje do `max_image_dimension_px` i zapisuje go **wyłącznie** do pliku tymczasowego w katalogu `tmp` (losowy UUID).
2. Tworzy rekord `identification_scans` (`status="queued"`) i rejestruje zadanie w `BackgroundTasks`.
3. Zadanie w tle wchodzi pod `async with vlm_semaphore:` (`asyncio.Semaphore(VLM_MAX_CONCURRENCY)`):
   - zmienia status na `processing`;
   - wywołuje `provider.analyze_image(tmp_path, scan_type)`;
   - w bloku `finally:` **natychmiast usuwa `tmp_path`** (niezależnie od sukcesu czy błędu VLM).
4. **Dopasowanie do istniejącej bazy (`WHERE deleted_at IS NULL`):**
   - Dla każdej detekcji z VLM serwis szuka po znormalizowanym `part_number` (z `mpn`) w `components WHERE deleted_at IS NULL`.
   - Jeśli znajdzie dopasowanie — ustawia `matched_component_id`, kopiuje `manufacturer_doc_url` (priorytet producenta) oraz `alldatasheet_url` (albo uzupełnia je z `datasheet.py`).
   - Dla `scan_type="device"`, gdy VLM rozpozna `detected_device_name`, serwis dodatkowo szuka dopasowania w `devices` oraz `device_trade_names` (`WHERE deleted_at IS NULL`). Jeśli urządzenie jest już w bazie, ustawia `matched_device_id` i może od razu wzbogacić odpowiedź o potwierdzone komponenty z `device_components`.
5. Zapisuje detekcje i zmienia status skanu na `completed` (lub `failed` z krótkim komunikatem w razie wyjątku).

### 5.2. Hooki cyklu życia FastAPI (`lifespan`)
Przy starcie backendu moduł wykonuje 3 lekkie operacje porządkowe:
1. **Czyszczenie `tmp`:** usuwa osierocone pliki tymczasowe pozostałe po ewentualnym restarcie/awarii kontenera.
2. **Recovery zadań:** wszystkie skany o statusie `queued` lub `processing` starsze niż np. 5 minut oznacza jako `failed` (klient nie wisi w nieskończoność na pollingu).
3. **Retencja 30 dni (TTL):** cykliczne (przy starcie + co 24 h lekkim taskiem w pętli) usunięcie rekordów `identification_scans`, dla których `created_at < NOW() - INTERVAL 30 DAY`.

### 5.3. Zatwierdzanie (`confirm`), mapowanie pól i punkty rangi (`point_events`)
- Wymaga zalogowanego użytkownika (bo `components.created_by` w `DB.md` wskazuje na `users.id`).
- Operacja w jednej transakcji bazodanowej:
  - Jeżeli klient poda `existing_component_id` — weryfikuje istnienie rekordu (`WHERE deleted_at IS NULL`) i ustawia `confirmed_component_id` oraz `review_status="confirmed"` (lub `"corrected"`).
  - Jeżeli użytkownik tworzy nowy komponent:
    - sprawdza w `components WHERE part_number = :mpn AND deleted_at IS NULL`, czy taki element już nie istnieje (indeks `(part_number, manufacturer)` w `DB.md` nie jest `UNIQUE`, więc deduplikacji pilnuje backend — w razie kolizji zwraca `409 Conflict` z `existing_component_id`);
    - mapuje pola na `components`:
      - `part_number` <- `mpn` (przycięte/zwalidowane do `VARCHAR(100)`),
      - `name` <- `name`,
      - `manufacturer` <- `manufacturer`,
      - `category` <- `component_type`,
      - `description` <- złożenie `function_description` + opcjonalnie `package_type` i `reusability_note`,
      - `manufacturer_doc_url` <- `manufacturer_doc_url` (jeśli podane przez użytkownika),
      - `alldatasheet_url` <- `alldatasheet_url`,
      - `vote_count = 0`, `is_verified = FALSE`, `created_by = current_user.id`;
    - wywołuje wspólną logikę dodania wpisu do `point_events` (`action='component_added'`, `ref_id=component.id`) i aktualizuje `users.points`.

---

## 6. Testy integracyjne API

W katalogu `backend/tests/identification/`:
- `test_router_disabled.py`: przy `IDENTIFICATION_ENABLED=false` `/status` zwraca `enabled: false`, a `POST /scans` zwraca `503` — reszta aplikacji startuje i odpowiada normalnie.
- `test_scan_flow.py`: pełny przepływ `POST /scans` -> wykonanie zadania z mockowanym `IdentificationProvider` -> `GET /scans/{id}` -> weryfikacja, że plik tymczasowy zniknął z dysku po inferencji -> `PATCH /detections/{id}` -> `POST /detections/{id}/confirm` tworzy dokładnie jeden rekord w `components` (z `is_verified=False`, `alldatasheet_url`) oraz wpis w `point_events`.
- `test_ttl_cleanup.py`: rekordy sprzed 31 dni są usuwane z `identification_scans` i `identification_detections`, ale zatwierdzony rekord w `components` pozostaje nienaruszony.

---

## 7. Kryteria ukończenia Etapu 2 (Definition of Done)

- [ ] Skrypt `db/02_identification.sql` bezbłędnie tworzy `identification_scans` i `identification_detections` po `db/schema.sql` (`BIGINT UNSIGNED`, poprawne FK).
- [ ] Wszystkie 6 endpointów `/api/identification/*` działa w Swagger UI (`/docs`) i obsługuje walidację oraz błędy.
- [ ] Pliki tymczasowe znikają z dysku po każdej inferencji (również przy błędzie VLM).
- [ ] Czyszczenie 30-dniowe i recovery przerwanych skanów są przetestowane.
- [ ] Testy integracyjne przechodzą na bazie testowej z mockowanym VLM.
