# VLM: plan poprawy dokładności i uziemienia w bazie danych

Stan na 2026-12-05, branch `kamil_ai`, prompt `v5`. Dokument uzupełnia `docs/vlm/plan.md` (Etapy 1–2 są wdrożone) i jest zsynchronizowany ze wspólnym planem indeksowania [`../llm/plan_rag.md`](../llm/plan_rag.md). Dotyczy `backend/app/modules/identification/`.

Analiza opiera się na kodzie (`service.py`, `mariadb_catalog.py`, `ai/prompts.py`, `ai/vlm_provider.py`, `ai/datasheet.py`, `config.py`), schemacie `db/schema.sql`, stanie bazy dev (18 900 komponentów, 50 urządzeń, 195 powiązań `device_components`, 11 instrukcji) oraz wynikach z `results/summary.json` i `results/index.html`.

## 1. Cel

1. Dokładniejsze wyniki VLM: mniej zgadywanych `part_number`, brak monologów i uciętych JSON-ów, mniej pustych wyników, trafniejsze `bbox`.
2. Uziemienie wyników w MariaDB przez **wspólną Warstwę A** z `plan_rag.md` (indeks symboliczny w RAM + relacje BOM), żeby aplikacja nie pokazywała nieistniejących części, a każdy element miał jawny status weryfikacji.

> **Kluczowa zasada architektury (wspólna z `plan_rag.md`):** Nie budujemy drugiego RAG-a ani nie używamy embeddingów wektorowych (`bge-m3`) do dopasowywania `part_number` z VLM — dla symboli alfanumerycznych wektory na 18 900 częściach z KiCada podsuwałyby losowe, nieistniejące na płytce układy. VLM korzysta wyłącznie ze wspólnej **Warstwy A** (słownik symboliczny + `device_components` + Reverse BOM) z `backend/app/core/knowledge_index/`.

## 2. Co pokazują dane z ewaluacji (`results/index.html`, prompt `v5`)

Dane z `results/summary.json` (30 zdjęć, prompt `v5`):

| Model / tryb | Poprawny JSON | Niepuste wyniki | Detekcje | Z `bbox` | Z `part_number` | Z `ocr_marking` |
| --- | --- | --- | --- | --- | --- | --- |
| qwen3-vl:4b, `pcb` | 17/18 | 14/17 | 84 | 84 | 28 | 44 |
| qwen3-vl:4b, `device` | 12/12 | 9/12 | 54 | 24 | 0 | 0 |
| nemotron-120b, `pcb` | 17/18 | 11/17 | 64 | 64 | 15 | 21 |
| nemotron-120b, `device` | 11/12 | 9/11 | 54 | 2 | 0 | 0 |

Konkretne źródła błędów znalezione w logach:
- **Kolejność kluczy w JSON (`summary` pierwsze, `part_number` przed `ocr_marking`):** przy `enable_thinking=false` Nemotron wykorzystuje pierwsze pole (`summary`) jako brudnopis na 300–400 słów recytacji zasad, co ucina JSON (`power_pcb.jpg`, `oscilloscope.jpg`) lub daje `detections: []` (`raspberry_pi.jpg`). Z kolei generowanie `part_number` przed `ocr_marking` powoduje dopisywanie sufiksów z pamięci (`ATMEGA328P-PU` w obudowie DIP na płytce `arduino_nano.jpg` z układem `TQFP-32`).
- **Wymuszanie liczby elementów („od 3 do 6” / „ZAWSZE 3–6 typowych”):** prawie każde wywołanie ma dokładnie 6 detekcji — modele powielają 4× ten sam kondensator, spisują piny z laminatu (`RX0 TX0`), a w trybie `device` Qwen rysuje fałszywe `bbox` na zamkniętych obudowach dla niewidocznych transformatorów.
- **Kategorie spoza słownika `DB.md`:** sam `_PCB_USER_PROMPT` używa frazy „regulatory napięcia”, więc oba modele ponad 15 razy wpisały `category: "regulator napięcia"` (zamiast `"zasilanie"`) oraz `"przycisk"`, `"zasilacz"`, `"dysk"`.
- **Śmieciowe `part_number` i `ocr_marking`:** częstotliwości kwarców (`32.768`, `40000`), wartości pasywne (`100µF` → wymyślone `V10000`), nazwy marek (`Intel`, `NXP`), druk z laminatu (`C101`, `R101`, `USB`, `HDMI` — z których `datasheet.py` buduje fałszywe linki `smdcode.net/en/smd-code/USB`).
- **Brudne `device_model`:** dopiski w nawiasach (`"Arduino Nano (klon)"`, `"EC 400W (PFC)"`) i wpisywanie symbolu chipu (`RP2350A0A2`) jako modelu urządzenia.

## 3. Co pokazuje kod i baza

| # | Obserwacja | Gdzie | Skutek |
| --- | --- | --- | --- |
| K1 | `find_component` robi dokładne `part_number = %s`, a `find_device` dokładne `manufacturer = %s AND model = %s`. | `mariadb_catalog.py` | Pudła na istniejących rekordach z `seed.sql` (`"Uno"` vs `"UNO R3"`, `"ATMEGA328P-PU"` vs `"ATmega328P"`, `"Raspberry Pi Foundation / Raspberry Pi 4 Model 2018"` vs `"Raspberry Pi / 4 Model B"`). |
| K2 | `ocr_marking` jest ignorowane przy dopasowaniu do bazy. | `service.py` | Ucięty odczyt jak `"16U2"` nie trafia w `ATmega16U2` z BOM-u `UNO R3`. |
| K3 | W bazie dev jest 18 900 komponentów (18 200 z KiCada, ~690 polskich, 151 w `device_components`), wszystkie z `trust_points = 0`. | MariaDB | Przy remisach `trust_points = 0` trzeba premiować rekordy powiązane z BOM-em i `source='manual'`. |
| K4 | Odpowiedź nie rozróżnia „potwierdzone w bazie” od „zgadnięte” — jest tylko `matched_component_id`. | `service.py`, `schemas.py` | UI traktuje oba przypadki tak samo. |
| K5 | `known_components` dopasowanego urządzenia są tylko doklejane, a nie służą do weryfikacji detekcji ani Reverse BOM. | `service.py` | Tracimy najskuteczniejsze źródło weryfikacji. |
| K6 | Tabela `device_eans` istnieje w schemacie, ale moduł jej nie używa. | `db/schema.sql`, `catalog.py` | Pomijamy deterministyczną identyfikację urządzenia po kodzie kreskowym. |
| K7 | `category` z VLM nie jest walidowana względem `CATEGORY_HINTS` z `DB.md`. | `schemas.py` | Niespójne kategorie. |
| K8 | Brak drugiego przebiegu na wycinku (crop) w pełnej rozdzielczości (dziś całe zdjęcie skalowane do 1280 px). | `image_utils.py` | Małe układy SMD mają za mało pikseli do pewnego OCR. |
| K9 | `FallbackVLMProvider` przełącza się tylko przy błędzie HTTP/parsowania, nie przy pustej liście detekcji. | `ai/fallback_provider.py` | Puste wyniki (18–35%) zostają puste. |
| K10 | Brak ewaluacji poprawności (precision/recall, halucynacje) — skrypt liczy tylko kształt JSON. | `eval_vlm.py` | Nie widać obiektywnego wpływu poprawek. |

## 4. Zasada nadrzędna: weryfikacja w bazie i bezpieczeństwo dopasowań

Każda detekcja w `IdentifiedDetection` dostaje pole `verification`:

| Status | Warunek | Jak pokazać w UI |
| --- | --- | --- |
| `confirmed` | Jednoznaczne trafienie w `components` (Warstwa A): dokładne po normalizacji (`ATmega328P`), albo po ucięciu sufiksu z **zamkniętej białej listy sufiksów obudowy** (`-PU`, `-AU`, `-MU`, `-N`, `-D`, `-DR`, `-DGK`, `-T3G`, `-TR`), albo potwierdzone w BOM-ie dopasowanego urządzenia. | Normalny wygląd, ranga zaufania, link do dokumentacji. |
| `candidate` | Dopasowanie luźniejsze: odległość Levenshteina ≤ 1, korekta OCR (`O↔0`, `I↔1`), albo dopasowanie nieczytelnego układu po `(category, package_type)` do BOM-u urządzenia. Odpowiedź zawiera do 3 kandydatów z bazy. | „Czy to jest X?”, wybór użytkownika. |
| `visual_only` | Brak dopasowania w bazie, ale jest fizyczne `bbox` i czytelny `ocr_marking` (lub pewna kategoria widocznego elementu). | Znacznik „niezweryfikowane”, przycisk „dodaj do bazy”. |
| `generic` | Brak `bbox` i brak OCR (wyłącznie elementy pochodzące z bazy: `expected_components` z BOM-u lub statystyki kategorii). | Osobna sekcja „W tym urządzeniu wg bazy”, bez zgadywania przez VLM. |

Reguły twarde (chroniące przed nieistniejącymi częściami):
- **Twarda zasada OCR → Part Number:** jeśli `ocr_marking` jest `null` (lub to wartość pasywna / częstotliwość / oznaczenie z laminatu `R101`, `C101`, `USB`, `HDMI`), backend zeruje `part_number = None` przed wyszukiwaniem w bazie i generowaniem linków `datasheet.py`.
- **Ochrona przed myleniem modeli (`LM7805` vs `LM7812`, `LM358` vs `LM385`):** status `confirmed` NIGDY nie może wynikać ze zmiany cyfry w rdzeniu ani z wyszukiwania wektorowego.
- **Klon wygrywa ze schematem oryginału:** jeśli na płytce `Arduino UNO` VLM odczytał wyraźny napis `CH340G`, wygrywa fizyczny odczyt z tabeli `components`, a nie `ATmega16U2` z BOM-u oryginału.
- **Kategorie zamknięte:** `category` spoza `CATEGORY_HINTS` jest mapowana słownikiem synonimów (np. `"regulator napięcia"` → `"zasilanie"`, `"przycisk"` → `"złącze"`), a bez dopasowania na `"moduł"`.

## 5. Plan realizacji (zsynchronizowany z `docs/llm/plan_rag.md`)

### Etap 0: Prompt `v6` i filtry higieny w backendzie (ok. 0,5 dnia — można robić od razu)
Niskie ryzyko, natychmiastowa redukcja halucynacji i uciętych JSON-ów:
1. Podmiana `backend/app/modules/identification/ai/prompts.py` na **`PROMPT_VERSION = "v6"`**:
   - kolejność przyczynowa pól w detekcji: `bbox` → `package_type` → `ocr_marking` → `part_number` → `manufacturer` → `category` → opis,
   - przeniesienie `summary` na sam koniec obiektu JSON + twardy zakaz meta-komentarzy (ucina monologi Nemotrona),
   - usunięcie wymogu „minimum 3” w `pcb` (zakres `0..8`, bez powielania kondensatorów) oraz całkowite usunięcie wymyślania wnętrza zamkniętych obudów w `device` (`0..6`, tylko elementy fizycznie widoczne z `bbox`),
   - jawne mapowanie kategorii z `DB.md` i czyste `device_manufacturer` / `device_model` bez dopisków w nawiasach.
2. Filtry w `schemas.py` / `datasheet.py`:
   - walidator `category` ze słownikiem synonimów do `CATEGORY_HINTS`,
   - zerowanie `part_number`, gdy `ocr_marking is None` lub gdy token jest oznaczeniem z laminatu (`R101`, `C101`), wartością pasywną (`100uF`, `102`), częstotliwością (`32.768`) albo nazwą portu (`USB`, `HDMI`) — eliminuje też fałszywe linki `smdcode.net`.
3. Aktualizacja testów (`test_schemas.py`, `test_datasheet.py`, `test_service.py`).

### Etap A: Pomiar jakości i złoty zbiór (ok. 1 dzień — przed większymi zmianami)
1. Ręczny opis 30 zdjęć z `results/datasets_eval` w `backend/tests/identification/golden/*.json` (widoczne `part_number`, kategorie, producent/model urządzenia, podzbiór ramek).
2. Rozszerzenie `backend/scripts/eval_vlm.py` o metryki:
   - precision i recall po `part_number`,
   - odsetek części nieistniejących (poza złotym zbiorem i poza bazą),
   - odsetek wyników pustych, poprawnych JSON, czas p50 / p95,
   - rozkład statusów `verification` (po Etapie B).
3. Zapisanie `results/baseline_v5.json` i porównanie z `v6` po Etapie 0.

### Etap B: Podpięcie wspólnej Warstwy A (`core/knowledge_index/symbolic.py`) — spójne z Etapami 1–3 z `plan_rag.md` (1–2 dni)
1. Współdzielona Warstwa A z `plan_rag.md` podpięta pod `CatalogLookup` (adapter kompatybilny z istniejącymi testami w `create_app()`):
   - normalizacja oznaczeń (casefold, usunięcie spacji/myślników/ukośników),
   - biała lista sufiksów obudowy dla `confirmed`,
   - wyszukiwanie po `ocr_marking` (w tym krótkie fragmenty jak `16U2` zawężone do BOM-u urządzenia),
   - `find_component_candidates(query, limit=3)` (prefiks + Levenshtein ≤ 1 + zamiany OCR `O↔0`, `I↔1`) → zawsze status `candidate`,
   - tie-breaker przy `trust_points = 0`: `(trust_points DESC, powiązany_z_BOM DESC, source='manual' DESC, id ASC)`.
2. Pobieranie pełnych rekordów z MariaDB jednym zapytaniem zbiorczym `WHERE id IN (...)` na współdzielonej puli `aiomysql`.
3. Dodanie pól `verification` i `candidates` do `IdentifiedDetection` w `schemas.py`.

### Etap C: Uziemienie urządzeń, BOM i Reverse BOM (1–2 dni)
1. **Rozmyte `find_device` w Warstwie A:** normalizacja tokenów (usunięcie powtórzonej nazwy producenta z `model` i słów typu `Foundation`), obsługa prefiksów bez rewizji (`"Uno"` → `"UNO R3"`, `"Archer C7"` → `"Archer C7 v2"`) oraz `device_trade_names` (uzupełnić seedy o `"Arduino Uno"`, `"Raspberry Pi 4"`, `"RPi 4B"`).
2. **Reverse BOM Lookup (dla samych płytek PCB bez obudowy):** jeśli VLM nie rozpoznał `device_model`, ale odczytał ≥ 2 potwierdzone układy (np. `GD32VF103TBU6` + `FUSB302B`), Warstwa A wyznacza urządzenie z największym przecięciem w `device_components` (`PINE64 Pinecil V1`).
3. **Uzgadnianie z `known_components`:**
   - pasujące detekcje dostają `confirmed`,
   - nieczytelne elementy z `bbox` pasujące po `(category, package_type)` do brakującego elementu z BOM-u dostają `candidate` z podpowiedzią z bazy,
   - pozostałe części z BOM-u trafiają do `expected_components` (*„W tym urządzeniu wg bazy znajdują się też…”*).
4. **Dekoder kodów kreskowych (EAN → `device_eans`):** opcjonalny krok deterministyczny (np. `zxing-cpp` / `pyzbar`, instalowany opcjonalnie, żeby nie obciążać serwera community) identyfikujący urządzenie z 100% pewnością przed VLM.
5. **Powiązane instrukcje:** dla potwierdzonych komponentów dołączenie listy instrukcji z `instruction_components`.

### Etap D: Kontrakt API i UI (równolegle z Etapem C, 1–2 dni)
1. Aktualizacja `docs/vlm/api_contract.md`: pola `verification`, `candidates`, `expected_components`, opcjonalny parametr wejściowy `device_id` (gdy użytkownik wybrał urządzenie przed skanem PCB).
2. Frontend (`frontend/app.js`) i aplikacja mobilna (`mobile/`):
   - wizualne rozróżnienie `confirmed` / `candidate` / `visual_only`,
   - wybór kandydata jednym kliknięciem i przycisk „dodaj do bazy” dla `visual_only` (human-in-the-loop),
   - sekcja „Według bazy w tym urządzeniu jest też…” zasilana z `expected_components`.

### Etap E: Jakość odczytu na trudnych zdjęciach — 2. przebieg crop, Visual RAG, stabilność (2–3 dni)
Wdrażać selektywnie na podstawie metryk z Etapu A:
1. **Drugi przebieg na wycinku (crop w pamięci z oryginalnej rozdzielczości):** dla maks. 3–4 detekcji z `bbox` i niską pewnością / niepełnym OCR — wycięcie z marginesem 10–15% i krótki mikro-prompt OCR (≤ 120 tokenów).
2. **Kontekstowy Visual RAG (tylko gdy znamy urządzenie lub mamy 3–5 kandydatów z Warstwy A):** wstrzyknięcie krótkiego bloku `<kontekst_katalogu>` (max 5–15 pozycji z BOM-u) do 2. przebiegu / skanu z podanym `device_id` wraz z regułą anty-sugestii (klon wygrywa z listą).
3. **Stabilność providerów:**
   - wymuszenie schematu JSON (Ollama `format` / NIM guided JSON) + domknięcie uciętego JSON przed ponowieniem,
   - obsługa HTTP 500 `token repeat limit reached` w Ollamie przez ponowienie z `repeat_penalty`,
   - rozszerzenie `FallbackVLMProvider` o ponowienie na drugim modelu przy pustej liście detekcji (tylko gdy nie oznaczono zdjęcia jako brak PCB).
4. **Kalibracja progów `confidence`** na złotym zbiorze i opcjonalna pętla zwrotna (anonimowe metryki statusów `verification` + przycisk „to nie to”).

## 6. Harmonogram łączny (LLM + VLM)

| Kolejność | Zadanie | Moduł | Szacunek | Zależności |
| --- | --- | --- | --- | --- |
| 1 | Prompt `v6` + filtry `schemas.py` / `datasheet.py` (Etap 0 VLM) | VLM | 0,5 dnia | brak |
| 2 | Złoty zbiór 30 zdjęć + metryki w `eval_vlm.py` (Etap A VLM) | VLM | 1 dzień | brak |
| 3 | Wspólna Warstwa A (`core/knowledge_index/symbolic.py`) + klient embeddingów (Etap 1 `plan_rag.md`) | Wspólny | 1–2 dni | brak |
| 4 | Warstwa B (`.npy` `float16`) + wspólny indexer przyrostowy + CLI `build_rag_index.py` (Etap 2 `plan_rag.md`) | Wspólny | 1–2 dni | 3 |
| 5 | Podpięcie Warstwy A+B w LLM i Warstwy A + BOM / Reverse BOM w VLM (Etap 3 `plan_rag.md` + B/C VLM) | LLM + VLM | 2 dni | 2, 4 |
| 6 | Kontrakty API, Compose, `.env`, UI statusów weryfikacji | Wspólny + UI | 1–2 dni | 5 |
| 7 | Ewaluacja RAG (`eval_rag.py`) i ewaluacja VLM + sprzątanie `search_terms.py` | LLM + VLM | 1 dzień | 5 |
| 8 | Drugi przebieg crop + stabilność providerów + EAN (Etap E VLM) | VLM | 2–3 dni | 2, 5 |

**Minimalny zestaw o największym wpływie (ok. 3–4 dni):** kroki `1 + 3 + 5` (prompt `v6` + filtry + wspólna Warstwa A z BOM-em i statusem `verification`). Już ten zestaw usuwa nieistniejące części w VLM i przyspiesza wyszukiwanie dokładne w LLM.

## 7. Ryzyka i decyzje do podjęcia

- **Fałszywe `confirmed` przy ucinaniu sufiksów:** pilnować zamkniętej białej listy sufiksów obudowy; każda zmiana cyfry w rdzeniu lub dopasowanie z BOM-u bez OCR to wyłącznie `candidate`.
- **Budżet czasu:** mediana VLM to 8–12 s (NIM max 60 s). Warstwa A w RAM dodaje < 1 ms. Drugi przebieg (crop) z Etapu E ograniczyć do max 3–4 elementów, żeby utrzymać p95 ≤ 20 s.
- **Opcjonalne zależności:** dekoder EAN (`zxing-cpp` / `pyzbar`) oraz `RAG_ENABLED` (embeddingi) muszą pozostać opcjonalne dla serwerów community bez GPU.
- **Decyzja UI:** czy pokazywać sekcję „W tym urządzeniu wg bazy” (`expected_components`) od razu pod skanem, czy w rozwijanej zakładce.

## 8. Metryki sukcesu

| Metryka | Stan (`v5`) | Cel |
| --- | --- | --- |
| Odsetek części nieistniejących (poza zdjęciem i bazą) | brak pomiaru; `device` prawie 100% zgadywanych | < 5% |
| Precision po `part_number` dla `confirmed` | brak pomiaru | ≥ 95% |
| Wyniki puste (`pcb`) | 18–35% | < 10% |
| Poprawny JSON | 94–100% | ≥ 97% |
| Czas skanu p95 | do 49–60 s (NIM) | ≤ 20 s |
| Dopasowania do bazy na urządzeniach z `seed.sql` / `seed2.sql` | brak (pudła na dokładnym `=`) | ≥ 80% trafień urządzeń i BOM |
