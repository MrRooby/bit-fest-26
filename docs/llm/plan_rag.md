# Plan wdrożenia RAG (wspólny indeks hybrydowy dla LLM i VLM)

Stan na 2026-12-05, branch `kamil_ai`. Kontekst problemu: [`raport_poprawek_asystenta.md`](./raport_poprawek_asystenta.md) oraz plan VLM: [`../vlm/plan_dokladnosc_i_baza.md`](../vlm/plan_dokladnosc_i_baza.md).

## 1. Cel

Asystent LLM ma znajdować właściwe rekordy w bazie niezależnie od jej wielkości: dziś 50 urządzeń, 11 instrukcji i 18 900 komponentów, docelowo dziesiątki razy więcej. Prompt ma mieć stałą długość (około 2–3 tys. znaków danych referencyjnych), a nowe rekordy mają być dostępne bez dopisywania synonimów ani zmian w kodzie.

Dodatkowo ten sam wspólny moduł indeksowania (jego warstwa symboliczna + relacje BOM) zasila moduł wizyjny **VLM** (`backend/app/modules/identification/`), eliminując duplikację połączeń z bazą, wolne `REGEXP_REPLACE` w SQL oraz halucynacje nieistniejących części.

Kryteria sukcesu:

- Pytanie zwykłym językiem po polsku znajduje rekordy opisane po angielsku (np. „kondensator” → „capacitor”).
- Pytanie z numerem części nadal trafia dokładnie w ten komponent (także z innym sufiksem obudowy, np. `ATMEGA328P-PU` → `ATmega328P`).
- Gdy w bazie nie ma nic pasującego, do modelu nie trafia nic przypadkowego.
- Dodanie lub zmiana rekordu w bazie (w tym powiązań `device_components` i `device_trade_names`) jest widoczna najpóźniej po kilku minutach.
- Czas odpowiedzi asystenta rośnie najwyżej o około 0,5 s względem dzisiejszego.
- Gdy `RAG_ENABLED=false` (serwer community bez embeddingów), warstwa symboliczna nadal działa zarówno dla LLM, jak i dla VLM.

## 2. Stan obecny w bazie (dev, 2026-12-05)

| Tabela | Wierszy | Uwagi |
| --- | --- | --- |
| `components` | 18 900 | Około 690 opisanych po polsku i powiązanych z urządzeniami lub instrukcjami, około 18 200 zaimportowanych po angielsku (z polem „Keywords:”) |
| `devices` | 50 | Opisy po polsku, otwarty sprzęt |
| `device_components` | 195 | 151 różnych komponentów |
| `instructions` | 11 | 300–500 znaków, po polsku |
| `instruction_components` | 23 | |

Wszystkie rekordy mają `trust_points = 0`. Tabele `components`, `devices`, `device_trade_names`, `device_components`, `instructions` i `instruction_components` mają kolumny `updated_at` (`DATETIME`, rozdzielczość 1 s) i `deleted_at` (miękkie usuwanie), co pozwala indeksować przyrostowo.

## 3. Architektura (jeden wspólny moduł: `backend/app/core/knowledge_index/`)

Zamiast utrzymywać osobny RAG w `assistant/` i osobne zapytania katalogowe w `identification/`, oba moduły korzystają z jednego indeksu w pamięci (`app.state.knowledge_index`) i jednej współdzielonej puli `aiomysql`:

```text
                       INDEKSOWANIE (w tle, przyrostowo — 1 wspólny proces)
MariaDB ──(updated_at >= znacznik - 2s)──► 1 loader SQL
   │                                          ├─► [Warstwa A: Indeks symboliczny w RAM, ~2 MB, bez AI]
   │                                          │    • norm_part / base_part -> [component_id]
   │                                          │    • norm_device / trade_name -> [device_id]
   │                                          │    • device_id -> BOM (component_ids)
   │                                          │    • Reverse BOM: component_id -> [device_ids]
   │                                          │
   │                                          └─► [Warstwa B: Wektory .npy float16, ~39 MB, gdy RAG_ENABLED=true]
   │                                               • embeddingi (API / bge-m3) dla devices, instructions, components
   └─(deleted_at IS NOT NULL)──► usunięcie z obu warstw

          KTO Z CZEGO KORZYSTA:
          • LLM (/api/assistant):      Warstwa A (numery części, BOM) + Warstwa B (pytania PL ↔ EN)
                                       ──► pobranie pełnych rekordów po PRIMARY KEY (WHERE id IN (...))
          • VLM (/api/identification): WYŁĄCZNIE Warstwa A (dokładne/sufiksowe dopasowanie OCR + BOM + Reverse BOM)
                                       ──► brak wektorów dla part_number (zero fałszywych części z podobieństwa)
```

Zasady:

- **Indeks trzyma tylko ID, typ, `updated_at`, klucze symboliczne i wektor.** Treść rekordów zawsze pobieramy świeżo z MariaDB po `PRIMARY KEY` (`WHERE id IN (...)`), więc w indeksie nie ma drugiej kopii opisów.
- **Rozdzielenie Warstwy A i B chroni przed halucynacjami i eliminuje skanowanie tabeli:**
  - Warstwa A w Pythonie (~2 MB RAM, budowana w ~0,1 s) zastępuje wolne `REGEXP_REPLACE(LOWER(part_number), ...)` w SQL na 18 900 wierszach i obsługuje oba modele nawet bez włączonych embeddingów.
  - Warstwa B (embeddingi) służy do wyszukiwania semantycznego w LLM (bariera PL ↔ EN). VLM nie używa wektorów do zgadywania `part_number`.
- **Bezpieczne odświeżanie przyrostowe (`DATETIME` 1 s):** zapytanie delta używa warunku `updated_at >= znacznik - 2 sekundy` (operacja nadpisania po `(typ, id)` jest idempotentna) oraz znacznika czasu z MariaDB (`MAX(updated_at)`), co eliminuje pominięcie rekordów z tej samej sekundy i rozjazd zegarów kontenerów.
- **Odświeżanie relacji urządzenia:** zmiany w `device_components` **oraz `device_trade_names`** odświeżają zarówno Warstwę A, jak i wektor danego urządzenia w Warstwie B.
- **Ranking przy remisie (`trust_points = 0`):** ponieważ dziś wszystkie rekordy mają `trust_points = 0`, kolejność przy wyborze duplikatów w Warstwie A to `(trust_points DESC, powiązany_z_BOM_lub_instrukcją DESC, source='manual' DESC, id ASC)`. W Warstwie B rekordy powiązane z `device_components` lub `instruction_components` dostają niewielką premię punktową (np. `+0.05` do `cosine_similarity`).
- **Kompatybilność z testami:** obecne protokoły `AssistantKnowledgeLookup` i `CatalogLookup` zostają bez zmian — `KnowledgeIndex` jest podpinany przez cienkie adaptery, więc testy wstrzykujące atrapy w `create_app()` działają dalej.
- **Słowa ogólne i słownik synonimów** (`search_terms.py`, rdzenie i mapowanie na kategorie) zastępuje wyszukiwanie semantyczne (Warstwa B). Usuwamy je po wdrożeniu etapu 3 i potwierdzeniu metryk w etapie 5.

## 4. Decyzje

| Decyzja | Przyjęte w planie | Alternatywa | Status |
| --- | --- | --- | --- |
| Zakres modułu | Wspólny `backend/app/core/knowledge_index/` (Warstwa A + B) dla LLM i VLM + jedna pula `aiomysql` | Osobny RAG w `assistant/` i osobny katalog w `identification/` | przyjęte |
| Gdzie trzymać wektory | Plik `.npz` / `.npy` (`float16`, ~39 MB) + metadane JSON w wolumenie backendu, w pamięci `numpy` | MariaDB Vector (wymaga MariaDB 11.7+, dziś 11.4, oraz zmiany schematu) | do potwierdzenia |
| Skąd embeddingi | Endpoint zgodny z OpenAI `/v1/embeddings`, konfigurowany w `.env` jak `LLM_*`. Domyślnie lokalna Ollama (`bge-m3`), opcjonalnie NIM | Tylko jeden dostawca na sztywno | do potwierdzenia |
| Model embeddingów | Wielojęzyczny (polskie pytania, angielskie opisy). Kandydaci: `bge-m3` (Ollama), wielojęzyczny model na NIM | Model tylko angielski: nie spełnia celu | wybór po teście z etapu 5 |
| Zimny start 19 tys. rekordów | Skrypt CLI `scripts/build_rag_index.py` do pre-buildu pliku indeksu; backend w tle liczy tylko delty | Liczenie wszystkich 19 tys. wektorów przy każdym czystym starcie kontenera | przyjęte |
| Gdy indeks wektorowy niedostępny | Działa Warstwa A (dokładne i znormalizowane symbole + BOM) | Wyłączenie asystenta | przyjęte |

Indeks przy tej skali: 19 tys. rekordów × 1024 wymiary × 2 bajty (`float16`) to około 39 MB RAM, a wyszukiwanie brute-force w `numpy` trwa kilka milisekund. Do około 200–300 tys. rekordów nie potrzeba osobnej bazy wektorowej.

Zmiana modelu embeddingów oznacza przebudowę Warstwy B. W pliku indeksu zapisujemy nazwę modelu i wymiar; przy niezgodności backend buduje Warstwę B od zera (Warstwa A działa natychmiast).

## 5. Etapy

### Etap 1. Wspólny fundament: Warstwa A (indeks symboliczny) i klient embeddingów

Pliki:
- `backend/app/core/knowledge_index/symbolic.py` (nowy — Warstwa A: normalizacja `part_number`, biała lista sufiksów obudowy, indeks urządzeń i `device_trade_names`, mapa BOM i Reverse BOM),
- `backend/app/core/knowledge_index/embeddings.py` (nowy — klient `/v1/embeddings`),
- `backend/app/modules/assistant/config.py`, `backend/.env.example`, `backend/pyproject.toml`, `docker-compose.yml`.

Zakres:
- `SymbolicCatalogIndex` (Warstwa A): ładowanie lekkich kolumn z MariaDB w jednym przebiegu (`id`, `part_number`, `manufacturer`, `source`, `trust_points`, powiązania BOM/instrukcje, urządzenia i nazwy handlowe) bez użycia AI.
- `EmbeddingProvider` (protokół) i `OpenAICompatibleEmbeddingProvider` na `httpx`, wzorem `llm_provider.py`: limit współbieżności, timeout, wsadowanie (`input` jako lista), obsługa opcjonalnych prefiksów zapytanie/dokument, mapowanie błędów (429 → busy, 5xx → upstream).
- Nowe ustawienia: `RAG_ENABLED`, `EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY`, `EMBEDDING_MODEL`, `EMBEDDING_BATCH_SIZE`, `EMBEDDING_TIMEOUT_SECONDS`, `RAG_INDEX_PATH`, `RAG_REFRESH_SECONDS`, `RAG_TOP_K`, `RAG_MIN_SIMILARITY`.
- Zależność: `numpy` w `pyproject.toml`.

Testy: normalizacja i biała lista sufiksów w `symbolic.py`, Reverse BOM, klient embeddingów na `httpx.MockTransport` (błędy i wsadowanie).

### Etap 2. Warstwa B (indeks wektorowy) i wspólny indexer przyrostowy

Pliki:
- `backend/app/core/knowledge_index/documents.py`, `vector_index.py`, `indexer.py` (nowe),
- `backend/scripts/build_rag_index.py` (nowy — CLI do jednorazowego pre-buildu pliku indeksu),
- `backend/app/main.py`, `backend/app/modules/assistant/router.py`, `backend/app/modules/identification/router.py`.

Zakres:
- `documents.py`: budowa tekstu rekordu, krótko i jednolicie:
  - urządzenie: `producent model · kategoria · nazwy handlowe · opis · podzespoły: nazwy komponentów`,
  - komponent: `oznaczenie · nazwa · kategoria · producent · opis`,
  - instrukcja: `tytuł · treść`; długie dzielone na fragmenty po około 500 znaków z nakładką około 50 znaków, ID fragmentu `instruction:<id>:<n>`.
- `vector_index.py`: macierz wektorów znormalizowanych `float16` (iloczyn skalarny = podobieństwo kosinusowe), metadane (`typ`, `id`, `updated_at`), atomowy zapis i odczyt (`.tmp` → `os.replace`), blokada pliku przy zapisie (`fcntl.flock`), wyszukiwanie top-K z filtrem typu i lekką premią (`+0.05`) dla rekordów powiązanych z BOM/instrukcją.
- `indexer.py`:
  - przy starcie: natychmiastowe załadowanie Warstwy A (~0,1 s) i wczytanie gotowego pliku Warstwy B (a gdy brak lub inny model — budowa Warstwy B w tle, bez blokowania startu FastAPI),
  - co `RAG_REFRESH_SECONDS` (np. 300 s): delta po `updated_at >= znacznik - 2s` dla `components`, `devices`, `device_trade_names`, `device_components`, `instructions`, `instruction_components` + usuwanie rekordów z `deleted_at IS NOT NULL`.
- Wspólna pula `aiomysql.Pool` i `KnowledgeIndex` inicjalizowane w `lifespan` (`main.py`), przekazywane do `assistant` i `identification` z zachowaniem wstrzykiwania atrap w testach.
- Status indeksu (gotowość Warstwy A i B, liczba rekordów, ostatnie odświeżenie) w logach i jako pole opcjonalne w `GET /api/assistant/status`.

Testy: budowa tekstów, atomowy zapis/odczyt, przyrostowość (nowy, zmieniony w tej samej sekundzie, zmieniona nazwa handlowa / BOM, usunięty rekord), przebudowa po zmianie modelu.

### Etap 3. Podpięcie wyszukiwania hybrydowego w LLM i Warstwy A w VLM

Pliki:
- LLM: `backend/app/modules/assistant/service.py`, `knowledge.py`, `mariadb_knowledge.py`,
- VLM: `backend/app/modules/identification/service.py`, `catalog.py`, `mariadb_catalog.py`, `schemas.py`.

Zakres (LLM):
1. Wyszukiwanie dokładne numerów części przez Warstwę A (zamiast `REGEXP_REPLACE` w SQL).
2. Embedding pytania (Warstwa B). Gdy pytanie jest krótkie i jest historia (np. „a jak go wylutować?”), łączymy je z poprzednim pytaniem użytkownika.
3. Top-K wektorów (np. K = 20) z odcięciem poniżej `RAG_MIN_SIMILARITY`.
4. Połączenie: najpierw trafienia z Warstwy A, potem semantyczne z Warstwy B według podobieństwa. Limity: max 3 urządzenia, 5 komponentów, 3 instrukcje.
5. Rozwinięcie po relacjach (`device_components`, `instruction_components`) i pobranie pełnych rekordów z MariaDB po `WHERE id IN (...)`.
6. Budżet kontekstu: obecne `MAX_CONTEXT_CHARS`; instrukcje bez ucinania do 400 znaków (fragmenty mają już kontrolowaną długość). Zapas użytkownika bez zmian.

Zakres (VLM — szczegóły w [`../vlm/plan_dokladnosc_i_baza.md`](../vlm/plan_dokladnosc_i_baza.md)):
1. Podpięcie Warstwy A do `CatalogLookup`: dopasowanie `part_number` / `ocr_marking` (dokładne, biała lista sufiksów, kandydaci), dopasowanie `device_manufacturer` + `device_model` (tokeny + `device_trade_names`) oraz Reverse BOM Lookup.
2. Wprowadzenie statusów weryfikacji (`confirmed`, `candidate`, `visual_only`, `generic`) i uzgadnianie detekcji z BOM-em urządzenia.

Testy: atrapa indeksu z ręcznie ustawionymi wektorami, kolejność wyników, próg, rozwinięcie relacji, degradacja przy `RAG_ENABLED=false`, wszystkie 4 statusy weryfikacji VLM.

### Etap 4. Konfiguracja wdrożenia

Pliki: `docker-compose.yml`, `backend/.env.example`, `docs/llm/api_contract.md`, `docs/vlm/api_contract.md`, `docs/backend/`.

- Zmienne `EMBEDDING_*` i `RAG_*` w Compose z wartościami domyślnymi dla lokalnej Ollamy.
- Wolumen na plik indeksu (z możliwością podłożenia gotowego pliku z `scripts/build_rag_index.py`), żeby nie budować 19 tys. wektorów od zera po każdym restarcie.
- `DATABASE_URL` w `backend/.env.example` z opisem uruchomienia lokalnego bez Compose.
- Instrukcja pobrania modelu embeddingów w Ollamie (`ollama pull bge-m3`).

### Etap 5. Ewaluacja na prawdziwych danych

Pliki: `backend/scripts/eval_rag.py` (nowy), `docs/llm/eval_rag.md` (nowy).

- Zestaw około 30 pytań do obecnej bazy z oczekiwanymi rekordami, np.:
  - „Co odzyskam z PinePhone'a?” → urządzenie PinePhone i jego podzespoły,
  - „Co zbuduję z TDA2030A?” → instrukcja „Wzmacniacz audio z TDA2030A…”,
  - „Do czego nada się RP2040?” → komponent RP2040, „Makropad USB na RP2040”,
  - „Czym zastąpić kondensator 100 µF?” → angielskie rekordy kondensatorów,
  - „Co wartościowego jest w drukarce?” → nic z bazy (sprawdzenie progu).
- Miary: recall@5, odsetek pytań bez fałszywego kontekstu, czas wyszukiwania.
- Na tej podstawie wybór modelu embeddingów i dobór `RAG_MIN_SIMILARITY`.

Kryterium akceptacji: recall@5 ≥ 0,8, brak przypadkowego kontekstu dla pytań spoza bazy w co najmniej 90% przypadków.

### Etap 6. Sprzątanie i dokumentacja

- Usunięcie słów ogólnych, rdzeni i słownika kategorii z `search_terms.py` oraz testów z wymyślonym katalogiem (`test_assistant_general_search.py`).
- Aktualizacja `docs/llm/wymagania_llm.md` i raportu poprawek.

## 6. Kolejność i podział pracy

| Etap | Zależy od | Można równolegle z |
| --- | --- | --- |
| 1. Warstwa A + klient embeddingów | — | Prompt VLM `v6` (Etap 0 w planie VLM), projekt pliku indeksu |
| 2. Warstwa B + indexer + CLI pre-build | 1 | Lista 30 pytań do ewaluacji RAG (Etap 5) |
| 3. Podpięcie w LLM i VLM | 2 | 4 (Compose, `.env`, kontrakty API) |
| 4. Konfiguracja wdrożenia | 1 | 3 |
| 5. Ewaluacja | 3 | Ewaluacja VLM na złotym zbiorze |
| 6. Sprzątanie | 5 | — |

## 7. Ryzyka

| Ryzyko | Skutek | Zabezpieczenie |
| --- | --- | --- |
| Pełna budowa 19 tys. wektorów przez API trwa długo lub uderza w limit (NIM: ~40 req/min) | Zimny start kontenera zajmuje wiele minut | Skrypt CLI `build_rag_index.py` (pre-build do wolumenu), wsadowanie, budowa w tle, Warstwa A działa natychmiast |
| Lokalny model na CPU wolno liczy 19 tys. rekordów | Jak wyżej | Jednorazowa budowa, potem tylko przyrosty |
| Pominięcie zmian z tej samej sekundy (`DATETIME` 1 s) lub rozjazd zegara DB/backend | Nowe rekordy znikają z indeksu | Warunek `updated_at >= znacznik - 2s` (idempotentne nadpisanie) i znacznik z MariaDB |
| Za niski próg podobieństwa | Przypadkowy kontekst, LLM „wymyśla” powiązania | Próg dobrany w etapie 5, test pytań spoza bazy; VLM nie korzysta z Warstwy B dla `part_number` |
| 18 tys. angielskich komponentów z KiCada zagłusza 690 opisanych po polsku | Gorszy ranking w czacie i remisy przy `trust_points = 0` | Tie-breaker w Warstwie A i premia `+0.05` w Warstwie B dla rekordów powiązanych z `device_components` / `instruction_components` |
| Kilka workerów backendu buduje indeks równolegle | Podwójne koszty, wyścig przy zapisie pliku | Blokada pliku (`fcntl.flock`) + atomowy zapis (`.tmp` → `os.replace`) |
| Wymiana modelu embeddingów | Niezgodny indeks | Nazwa modelu i wymiar w metadanych pliku, automatyczna przebudowa Warstwy B |

## 8. Poza zakresem

- Zmiana schematu bazy i MariaDB Vector, chyba że zespół wybierze tę opcję w sekcji 4.
- Tool calling (model sam wywołuje wyszukiwanie). Do rozważenia, jeśli wyniki etapu 5 nie wystarczą.
- Uzupełnianie danych (`device_components`, powiązania instrukcji). Indeks znajdzie tylko to, co jest w bazie, więc to osobna praca na danych.

## 9. Stan wdrożenia (2026-12-05, branch `kamil_ai`)

Zrobione (etapy 1–3 po stronie LLM, część etapu 4):

| Element | Pliki |
| --- | --- |
| Warstwa A (`SymbolicCatalogIndex`): normalizacja, biała lista sufiksów obudowy, remisy przy `trust_points = 0`, BOM i odwrotny BOM, 4 metody dla VLM | `backend/app/core/knowledge_index/symbolic.py` |
| Klient `/v1/embeddings` (`httpx`, wsadowanie, prefiksy, 429 → busy, 5xx → upstream) | `embeddings.py`, ustawienia `config.py` |
| Teksty rekordów, fragmenty instrukcji 500/50 | `documents.py` |
| Indeks `float16`, premia `+0.05` dla rekordów z BOM/instrukcją (próg liczony bez premii), zapis `.tmp` → `os.replace` pod `fcntl.flock`, blokada budowy dla wielu workerów | `vector_index.py` |
| Indexer: pełne ładowanie A, plik B albo budowa w tle, delta `updated_at >= znacznik - 2 s` (osobny znacznik na tabelę i warstwę, `MAX(updated_at)` z bazy), relacje `device_components` / `device_trade_names` odświeżają klucze, BOM i wektor urządzenia | `indexer.py`, `source.py` |
| CLI pre-build | `backend/scripts/build_rag_index.py` |
| Podpięcie w asystencie: adapter `IndexedKnowledgeLookup` (Warstwa A zamiast `REGEXP_REPLACE`, `hybrid_search` z Warstwą B), pobieranie rekordów po `WHERE id IN (...)`, pole `knowledge_index` w `/status` | `backend/app/modules/assistant/indexed_knowledge.py`, `service.py`, `router.py`, `mariadb_knowledge.py` |
| Zmienne `RAG_*` / `EMBEDDING_*`, wolumen `./backend/data:/app/data` | `docker-compose.yml`, `backend/.env.example` |

Decyzje podjęte przy wdrożeniu:

- Ustawienia `RAG_*` / `EMBEDDING_*` są w `app/core/knowledge_index/config.py` (`KnowledgeIndexSettings`), a nie w `assistant/config.py`, bo z indeksu korzysta też VLM.
- Nakładka 2 s zwraca przy każdej delcie wiersze już przetworzone. Embedding liczony jest tylko wtedy, gdy zmienił się tekst dokumentu (skrót tekstu zapisany w pliku indeksu), więc druga zmiana w tej samej sekundzie nie ginie, a niezmienione rekordy nie kosztują wywołań API.
- Sufiks doklejony bez separatora (`LM7805CT`) jest zdejmowany tylko z listy wieloliterowej i tylko wtedy, gdy rdzeń istnieje w indeksie. Litery pojedyncze (`P`, `N`) tylko po separatorze (`NE555-N`), bo `ATmega328P` ≠ `ATmega328`.
- Producent przy dopasowaniu: równy albo zawarty w dłuższej nazwie, min. 4 znaki (`ST` nie pasuje do `Texas Instruments`).
- Indeks tworzy na razie `setup_assistant` (gdy jest `DATABASE_URL`, asystent włączony i brak wstrzykniętej wiedzy) i zapisuje go w `app.state.knowledge_index`. Jeśli `app.state.knowledge_index` istnieje wcześniej (docelowo z `main.py`), asystent go używa i nie zamyka.

Zrobione:
- Wspólne spięcie w `main.py` (jeden `KnowledgeIndex` dla LLM i VLM) oraz adapter VLM `IndexedCatalogLookup` (`identification/indexed_catalog.py`) + pobór po ID w `mariadb_catalog.py`.
- Dopisanie `backend/data/` do `.gitignore`.
- Przekazywanie kontekstu skanu VLM (`scan_context`) do `POST /api/assistant/ask`.
- Skrypt ewaluacji `backend/scripts/eval_rag.py` (25 pytań + metryki `recall_at_5` i czystość pytań spoza bazy).

Do zrobienia:

- Pobranie modelu embeddingów (`ollama pull bge-m3`), uruchomienie `eval_rag.py` na żywej bazie i dobór progu `RAG_MIN_SIMILARITY` (dziś domyślnie 0,45).
- Etap 6: usunięcie `search_terms.py` po potwierdzeniu metryk na żywych embeddingach.
- Obraz Dockera nie zawiera katalogu `scripts/`, więc pre-build uruchamia się z hosta (`DATABASE_URL` na `localhost`), a plik trafia do `backend/data/`. Katalog `backend/data/` warto dopisać do `.gitignore`.
- Twarde usunięcie wiersza (`DELETE`, kaskady FK) nie zmienia `updated_at`, więc delta go nie widzi; zniknie dopiero po restarcie (pełne ładowanie Warstwy A). Aplikacja używa miękkiego usuwania, więc to dotyczy tylko ręcznych zmian w bazie.
