# Etap 3 — Frontend React Native i lokalny SQLite

Powrót do indeksu: [Plan wdrożenia](./plan_wdrozenia.md) | Poprzedni: [Etap 2](./etap_2_backend_db.md)

---

## 1. Cel etapu

Dodanie w aplikacji mobilnej React Native czytelnego, odpornego na brak internetu i łatwego do stylowania ekranu modułu identyfikacji komponentów, zintegrowanego z:
- lokalną bazą danych **SQLite** na telefonie (przechowywanie zdjęć i historii wyników użytkownika offline);
- API backendu z [Etapu 2](./etap_2_backend_db.md) (wyłącznie na czas inferencji oraz zatwierdzania do wspólnej bazy `components`).

---

## 2. Lokalny SQLite na telefonie (dane użytkownika i zdjęcia)

Ponieważ serwer nie przechowuje zdjęć użytkowników po zakończeniu analizy, aplikacja mobilna jest jedynym właścicielem obrazu i prywatnej historii skanów.

### 2.1. Plik zdjęcia na urządzeniu
- Po zrobieniu lub wybraniu zdjęcia aplikacja kopiuje/zapisuje skompresowaną wersję (max `1280–1600 px`, JPEG) do stałego katalogu aplikacji na telefonie (np. `FileSystem.documentDirectory + "identification_scans/"`).
- Kopia jest zapisywana w lokalnym pliku przed wysłaniem do backendu — dzięki temu nawet w razie utraty zasięgu użytkownik może ponowić wysłanie później.

### 2.2. Proponowane tabele w lokalnym SQLite
1. **`local_identification_scans`**
   - `local_id` (`TEXT PRIMARY KEY`, UUID)
   - `remote_scan_id` (`TEXT NULL` — ID zwrócone przez serwer)
   - `scan_type` (`TEXT NOT NULL` — `pcb` | `device`)
   - `local_image_uri` (`TEXT NOT NULL`)
   - `status` (`TEXT NOT NULL` — `pending_upload` | `queued` | `processing` | `completed` | `failed`)
   - `summary` (`TEXT NULL`)
   - `detected_device_name` (`TEXT NULL`)
   - `error_message` (`TEXT NULL`)
   - `created_at` (`INTEGER NOT NULL`)
   - `completed_at` (`INTEGER NULL`)
2. **`local_identification_detections`**
   - `local_id` (`TEXT PRIMARY KEY`)
   - `local_scan_id` (`TEXT NOT NULL REFERENCES local_identification_scans(local_id) ON DELETE CASCADE`)
   - `remote_detection_id` (`TEXT NULL`)
   - `component_type`, `name`, `manufacturer`, `mpn`, `package_type`, `ocr_marking`, `function_description`, `reusability_note`
   - `confidence` (`REAL NOT NULL`)
   - `bbox_json` (`TEXT NULL`)
   - `datasheet_url` (`TEXT NULL`)
   - `smd_lookup_url` (`TEXT NULL`)
   - `review_status` (`TEXT NOT NULL`)
   - `confirmed_component_id` (`TEXT NULL`)

> Po pobraniu wyniku `completed` z backendu dane trafiają do SQLite — od tego momentu użytkownik przegląda historię skanów, opisy komponentów i zdjęcia **w pełni offline**. Zdjęcia ze skanów AI pozostają wyłącznie lokalnie na telefonie (nie trafiają do tabeli `images` w MariaDB). Natomiast akcja „Dodaj do mojego zapasu” po skanie wysyła żądanie do backendowej tabeli `inventory_items` w MariaDB. Otwieranie zewnętrznego linku do dokumentacji wymaga internetu (albo podglądu wcześniej pobranego komponentu z lokalnej paczki bazy `components`).

---

## 3. Przepływ UX na telefonie

1. **Dostępność modułu:** przy wejściu do zakładki aplikacja sprawdza `GET /api/identification/status` (z krótkim timeoutem).
   - Jeśli `enabled: false` lub brak sieci — sekcja „Nowy skan” jest czytelnie zablokowana komunikatem (np. „Analiza AI wymaga połączenia z serwerem obsługującym AI”), ale **historia zapisanych lokalnie skanów pozostaje dostępna**.
2. **Wykonanie / wybór zdjęcia:**
   - Przełącznik trybu przed wysłaniem: **„Płytka PCB”** (`pcb`) vs **„Całe urządzenie”** (`device`).
   - Przycisk **Aparat** lub **Galeria**, lokalne zmniejszenie zdjęcia przed wysłaniem (oszczędza transfer i przyspiesza `qwen3-vl:4b-instruct`).
3. **Oczekiwanie na wynik:**
   - Wysłanie `POST /api/identification/scans` -> otrzymanie `202` i `scan_id`.
   - Polling `GET /api/identification/scans/{id}` co ~1,5–2 s z czytelnym stanem (`W kolejce...` -> `Analizuję zdjęcie...`), możliwością wyjścia do historii i powrotu później.
4. **Widok wyniku (czytelny układ dzielony góra / dół):**
   - **Góra — `ScanImageOverlay`:** zdjęcie z opcjonalnymi, cienkimi ramkami `bbox` i małymi numerowanymi znacznikami (`1`, `2`, `3`...) zamiast długich etykiet zasłaniających płytkę. Przełącznik „Pokaż/ukryj ramki” (gdy brak `bbox` z modelu, przełącznik jest ukryty i wyświetla się samo zdjęcie).
   - **Dół — lista kart `DetectionCard`:** każda karta ma numer (`#1`), nazwę/MPN, kategorię, funkcję, odznakę pewności (`ConfidenceBadge`) i akcje:
     - **Dokumentacja** (otwiera link producenta lub AllDatasheet w przeglądarce / InAppBrowser zgodnie z `PLAN.md`),
     - **Popraw** (otwiera `DetectionReviewModal`),
     - **Zatwierdź do bazy** (wywołuje `POST /detections/{id}/confirm`),
     - *(opcjonalnie po spięciu z resztą aplikacji)* **Dodaj do mojego zapasu** (zapis w tabeli `inventory_items` w MariaDB).
   - **Dwukierunkowa interakcja:** kliknięcie numeru na zdjęciu przewija listę do odpowiedniej karty i ją wyróżnia; kliknięcie karty podświetla jej ramkę na zdjęciu.

---

## 4. Łatwe dostosowywanie wyglądu (architektura UI)

Aby zespół frontendowy mógł szybko dopasować moduł do klimatu „post-apo śmieciarstwa” i reszty aplikacji bez przepisywania logiki:

1. **Zero danych prezentacyjnych w odpowiedzi API:** backend zwraca wyłącznie surowe dane (`confidence: 0.87`, `bbox: {x, y, w, h}`, `review_status`), nigdy kolorów czy gotowych klas CSS.
2. **Jeden plik tokenów stylu — `theme.ts`:**
   - Kolory tła, kart, obramowań i tekstu.
   - Kolory i grubość ramek `bbox` (stan zwykły vs aktywny/podświetlony).
   - Progi i kolory dla `ConfidenceBadge` (np. `>= 0.80` wysoka pewność, `>= 0.50` średnia, `< 0.50` niska — do weryfikacji).
   - Odstępy i zaokrąglenia.
3. **Rozdzielenie na 4 małe, czyste komponenty:**
   ```text
   mobile/src/modules/identification/
   ├── theme.ts                         # Jedyne miejsce do szybkiej zmiany wyglądu
   ├── api/identificationApi.ts         # Klient REST API modułu
   ├── storage/identificationDb.ts      # Operacje SQLite na telefonie
   ├── hooks/useIdentificationScan.ts   # Upload, kompresja, polling, zapis offline
   ├── screens/
   │   ├── IdentificationHomeScreen.tsx # Nowy skan + lokalna historia
   │   └── ScanResultScreen.tsx         # Widok wyników + akcje review/confirm
   └── components/
       ├── ScanImageOverlay.tsx         # Zdjęcie + opcjonalne ramki i numery
       ├── DetectionCard.tsx            # Karta pojedynczego komponentu
       ├── ConfidenceBadge.tsx          # Odznaka pewności (0..1 -> etykieta + kolor)
       └── DetectionReviewModal.tsx     # Modal poprawy pól i zatwierdzenia
   ```
   Dzięki temu zmiana kształtu kart czy zmiana ramek `bbox` na same kropki/piny dotyczy wyłącznie pojedynczego pliku komponentu i `theme.ts`.

---

## 5. Kryteria ukończenia Etapu 3 (Definition of Done)

- [ ] Aplikacja poprawnie wykrywa stan wyłączonego modułu z `GET /api/identification/status` i nie blokuje innych ekranów.
- [ ] Zdjęcia i wyniki zapisują się w lokalnym SQLite i są w pełni czytelne bez dostępu do internetu.
- [ ] Układ `ScanImageOverlay` + `DetectionCard` działa czytelnie na małym ekranie telefonu (w tym gdy `bbox` jest `null`).
- [ ] Linki do dokumentacji otwierają się zewnętrznie / w bezpiecznym widoku przeglądarki bez pobierania PDF-ów z AllDatasheet.
- [ ] Przepływ `Popraw` -> `Zatwierdź` zapisuje komponent we wspólnej bazie na serwerze i aktualizuje stan lokalnej karty w SQLite.
