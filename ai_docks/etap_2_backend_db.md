# Etap 2 — Backend FastAPI i integracja z MariaDB

Powrót do indeksu: [Plan wdrożenia](./plan_wdrozenia.md) | Poprzedni: [Etap 1](./etap_1_ai_core.md)

---

## 1. Cel etapu

Wpięcie gotowego rdzenia AI z [Etapu 1](./etap_1_ai_core.md) w backend FastAPI i główną bazę **MariaDB**, przy zachowaniu pełnej izolacji modułu, braku trwałego przechowywania zdjęć na serwerze oraz automatycznej 30-dniowej retencji metadanych skanów.

---

## 2. Zależności wejściowe od zespołu (checklista przed kodowaniem DB)

Ten etap startuje po otrzymaniu dokładnego schematu bazy i konwencji backendu od zespołu:
- [ ] Wybrany stack DB w głównym backendzie (rekomendowane: SQLAlchemy 2.0 async + Alembic + `aiomysql`/`asyncmy` lub synchroniczne `pymysql`).
- [ ] Konwencja kluczy głównych (`INT AUTO_INCREMENT` vs `CHAR(36)`/`UUID`) — tabele modułu muszą używać tego samego typu PK co `users` i `components`.
- [ ] Dokładne nazwy i kolumny wspólnych tabel:
  - `users` (klucz `id` pod `user_id`),
  - `components` (jakie kolumny są wymagane przy tworzeniu nowego komponentu, czy `mpn` jest unikalny/indeksowany, jak nazywa się kolumna z linkiem do dokumentacji),
  - `devices` (czy podpinamy opcjonalne `confirmed_device_id` dla trybu `device`).
- [ ] Mechanizm autoryzacji FastAPI (np. zależność `get_current_user` z JWT, lub tymczasowy tryb bez auth na wczesnym etapie dev).

---

## 3. Model danych MariaDB (2 tabele modułu)

Zamiast 5 tabel z pierwotnej notatki stosujemy uproszczony, przejrzysty schemat 2 tabel powiązanych ze wspólną bazą. **Nie ma tu ścieżki do pliku zdjęcia na serwerze**, ponieważ obrazy po inferencji są natychmiast usuwane i przechowywane wyłącznie na telefonie użytkownika.

### 3.1. Tabela `identification_scans`
| Kolumna | Typ (MariaDB) | Ograniczenia / uwagi |
|---|---|---|
| `id` | `BIGINT` (lub `CHAR(36)` zgodnie z projektem) | `PRIMARY KEY` |
| `user_id` | typ PK z `users.id` | `FOREIGN KEY REFERENCES users(id) ON DELETE SET NULL`, `NULL` |
| `scan_type` | `VARCHAR(16)` | `NOT NULL` (`pcb` \| `device`) |
| `status` | `VARCHAR(16)` | `NOT NULL`, indeks (`queued` \| `processing` \| `completed` \| `failed`) |
| `provider` | `VARCHAR(64)` | `NOT NULL` (np. `openai_compatible`) |
| `model_name` | `VARCHAR(128)` | `NOT NULL` (np. `qwen3-vl:4b`) |
| `summary` | `TEXT` | `NULL` (opis płytki/urządzenia z VLM) |
| `detected_device_name` | `VARCHAR(255)` | `NULL` |
| `error_message` | `VARCHAR(512)` | `NULL` (bezpieczny komunikat błędu dla użytkownika/logów) |
| `created_at` | `DATETIME` | `NOT NULL`, indeks (pod retencję 30 dni) |
| `completed_at` | `DATETIME` | `NULL` |

### 3.2. Tabela `identification_detections`
| Kolumna | Typ (MariaDB) | Ograniczenia / uwagi |
|---|---|---|
| `id` | `BIGINT` (lub `CHAR(36)`) | `PRIMARY KEY` |
| `scan_id` | typ PK z `identification_scans.id` | `NOT NULL`, `FOREIGN KEY REFERENCES identification_scans(id) ON DELETE CASCADE`, indeks |
| `component_type` | `VARCHAR(64)` | `NOT NULL` |
| `name` | `VARCHAR(255)` | `NOT NULL` |
| `manufacturer` | `VARCHAR(128)` | `NULL` |
| `mpn` | `VARCHAR(128)` | `NULL`, indeks |
| `package_type` | `VARCHAR(64)` | `NULL` |
| `ocr_marking` | `VARCHAR(128)` | `NULL` |
| `function_description` | `TEXT` | `NOT NULL` |
| `reusability_note` | `TEXT` | `NULL` |
| `confidence` | `DECIMAL(3,2)` | `NOT NULL` (`0.00..1.00`) |
| `bbox_json` | `JSON` | `NULL` (`{"x": ..., "y": ..., "w": ..., "h": ...}`) |
| `matched_component_id` | typ PK z `components.id` | `NULL`, `FOREIGN KEY REFERENCES components(id) ON DELETE SET NULL` |
| `datasheet_url` | `VARCHAR(512)` | `NULL` (link producenta z `components` albo AllDatasheet) |
| `smd_lookup_url` | `VARCHAR(512)` | `NULL` (pomocniczo dla krótkich kodów SMD) |
| `review_status` | `VARCHAR(16)` | `NOT NULL`, domyślnie `pending` (`pending` \| `confirmed` \| `corrected` \| `rejected`) |
| `confirmed_component_id` | typ PK z `components.id` | `NULL`, `FOREIGN KEY REFERENCES components(id) ON DELETE SET NULL` |
| `created_at` | `DATETIME` | `NOT NULL` |
| `reviewed_at` | `DATETIME` | `NULL` |

> **Ważna gwarancja spójności:** `ON DELETE SET NULL` na relacji do `components` oraz `ON DELETE CASCADE` wyłącznie między `identification_scans` i `identification_detections` sprawiają, że automatyczne czyszczenie starych skanów po 30 dniach **nigdy nie usunie** komponentu zatwierdzonego we wspólnej tabeli `components`.

---

## 4. Kontrakt REST API modułu (`/api/identification`)

Wszystkie endpointy poza `/status` zwracają `503 Service Unavailable` z czytelnym komunikatem JSON, gdy `IDENTIFICATION_ENABLED=false`.

| Metoda | Endpoint | Cel | Kody odpowiedzi |
|---|---|---|---|
| `GET` | `/api/identification/status` | Informacja dla aplikacji mobilnej, czy moduł AI jest aktywny oraz jakie są limity (`max_file_size_mb`, `supported_scan_types`). | `200` |
| `POST` | `/api/identification/scans` | Upload pliku zdjęcia (`multipart/form-data`: `file`, `scan_type`). Walidacja, zapis tylko do pliku tymczasowego, utworzenie skanu `queued`, zlecenie `BackgroundTask`. | `202`, `413` (za duży plik), `415` (zły format), `503` (wyłączony) |
| `GET` | `/api/identification/scans/{scan_id}` | Pobranie statusu (`queued` \| `processing` \| `completed` \| `failed`), podsumowania oraz listy wykrytych komponentów. Sprawdzenie własności (`user_id`). | `200`, `403`, `404` |
| `DELETE` | `/api/identification/scans/{scan_id}` | Ręczne usunięcie metadanych skanu przez użytkownika przed upływem 30 dni. | `204`, `403`, `404` |
| `PATCH` | `/api/identification/detections/{detection_id}` | Korekta pól (`name`, `manufacturer`, `mpn`, `component_type`, `package_type`) lub odrzucenie (`review_status="rejected"`). | `200`, `403`, `404`, `422` |
| `POST` | `/api/identification/detections/{detection_id}/confirm` | Zatwierdzenie detekcji i powiązanie z `components`: albo podpięcie pod `existing_component_id`, albo utworzenie nowego komponentu (z opcjonalnymi poprawkami w body). | `200`, `403`, `404`, `409` (konflikt MPN), `422` |

### Przykładowa odpowiedź `GET /api/identification/scans/{scan_id}`
```json
{
  "id": 42,
  "scan_type": "pcb",
  "status": "completed",
  "model_name": "qwen3-vl:4b",
  "summary": "Płytka zasilacza impulsowego z regulatorem napięcia i mikrokontrolerem.",
  "detected_device_name": null,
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
      "datasheet_url": "https://www.alldatasheet.com/view.jsp?Searchword=AMS1117-3.3",
      "smd_lookup_url": null,
      "review_status": "pending",
      "confirmed_component_id": null
    }
  ]
}
```

---

## 5. Mechanika `service.py`, `repository.py` i `router.py`

### 5.1. Przetwarzanie bez przechowywania zdjęć
1. `POST /scans` waliduje plik (rozmiar + nagłówek obrazu), usuwa EXIF, skaluje do `max_image_dimension_px` i zapisuje go **wyłącznie** do pliku tymczasowego w katalogu `tmp` (losowy UUID).
2. Tworzy rekord `identification_scans` (`status="queued"`) i rejestruje zadanie w `BackgroundTasks`.
3. Zadanie w tle wchodzi pod `async with vlm_semaphore:` (`asyncio.Semaphore(VLM_MAX_CONCURRENCY)`):
   - zmienia status na `processing`;
   - wywołuje `provider.analyze_image(tmp_path, scan_type)`;
   - w bloku `finally:` **natychmiast usuwa `tmp_path`** (niezależnie od sukcesu czy błędu VLM).
4. Dla każdej detekcji z VLM serwis:
   - wyszukuje dopasowanie po znormalizowanym `mpn` w wspólnej tabeli `components`;
   - jeśli `components` ma oficjalny link producenta — ustawia `matched_component_id` i ten link jako `datasheet_url` (zgodnie z `PLAN.md`);
   - w przeciwnym razie generuje link zapasowy AllDatasheet przez `datasheet.py` (oraz ewentualnie `smd_lookup_url`).
5. Zapisuje detekcje i zmienia status skanu na `completed` (lub `failed` z krótkim komunikatem w razie wyjątku).

### 5.2. Hooki cyklu życia FastAPI (`lifespan`)
Przy starcie backendu moduł wykonuje 3 lekkie operacje porządkowe:
1. **Czyszczenie `tmp`:** usuwa osierocone pliki tymczasowe pozostałe po ewentualnym restarcie/awarii kontenera.
2. **Recovery zadań:** wszystkie skany o statusie `queued` lub `processing` starsze niż np. 5 minut oznacza jako `failed` (klient nie wisi w nieskończoność na pollingu).
3. **Retencja 30 dni (TTL):** cykliczne (np. przy starcie + co 24 h lekkim taskiem w pętli) usunięcie rekordów `identification_scans`, dla których `created_at < NOW() - INTERVAL 30 DAY`.

### 5.3. Zatwierdzanie (`confirm`) i ochrona przed duplikatami
- Operacja w jednej transakcji bazodanowej.
- Jeżeli klient poda `existing_component_id` — weryfikuje istnienie rekordu w `components` i ustawia `confirmed_component_id` oraz `review_status="confirmed"` (lub `"corrected"`, jeśli użytkownik poprawił wcześniej pola).
- Jeżeli użytkownik tworzy nowy komponent:
  - najpierw sprawdza, czy `mpn` (jeśli podany) już istnieje w `components`, żeby nie tworzyć duplikatów;
  - jeśli istnieje — zwraca `409 Conflict` z `existing_component_id` (albo automatycznie linkuje, zależnie od flagi w requestcie);
  - jeśli nie istnieje — tworzy nowy wpis w `components` (wraz z `datasheet_url`) i zapisuje `confirmed_component_id`.

---

## 6. Testy integracyjne API

W katalogu `backend/tests/identification/`:
- `test_router_disabled.py`: przy `IDENTIFICATION_ENABLED=false` `/status` zwraca `enabled: false`, a `POST /scans` zwraca `503` — reszta aplikacji startuje i odpowiada normalnie.
- `test_scan_flow.py`: pełny przepływ `POST /scans` -> wykonanie zadania z mockowanym `IdentificationProvider` -> `GET /scans/{id}` -> weryfikacja, że plik tymczasowy zniknął z dysku po inferencji -> `PATCH /detections/{id}` -> `POST /detections/{id}/confirm` tworzy dokładnie jeden rekord w `components`.
- `test_ttl_cleanup.py`: rekordy sprzed 31 dni są usuwane z `identification_scans` i `identification_detections`, ale zatwierdzony rekord w `components` pozostaje nienaruszony (z `confirmed_component_id` ustawionym na `NULL` lub bez błędu FK).

---

## 7. Kryteria ukończenia Etapu 2 (Definition of Done)

- [ ] Migracja Alembic tworzy `identification_scans` i `identification_detections` poprawnie podłączone pod `users` i `components`.
- [ ] Wszystkie 6 endpointów `/api/identification/*` działa w Swagger UI (`/docs`) i obsługuje walidację oraz błędy.
- [ ] Pliki tymczasowe znikają z dysku po każdej inferencji (również przy błędzie VLM).
- [ ] Czyszczenie 30-dniowe i recovery przerwanych skanów są przetestowane.
- [ ] Testy integracyjne przechodzą na bazie testowej z mockowanym VLM.
