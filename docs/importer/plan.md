# Plan importera danych o komponentach

Plan narzędzia, które zasila bazę komponentów **Elektroświadomości** danymi startowymi z otwartych źródeł. Zgodny z `PLAN.md` (sekcja „Import danych startowych”) i `DB.md`.

---

## 1. Cel i granice

**Cel:** zapełnić tabelę `components` kilkoma tysiącami prawdziwych części z oznaczeniem, producentem, kategorią, opisem i linkiem do dokumentacji producenta. Dzięki temu baza od pierwszego dnia jest użyteczna dla wyszukiwania, własnego zapasu, ogłoszeń i dopasowania wyników VLM (`CatalogLookup`).

**Co to jest:** jednorazowo uruchamiane narzędzie wiersza poleceń. Jego wynikiem jest plik seeda SQL wgrywany ręcznie, tak jak pozostałe seedy.

**Czego to nie jest:**
- To nie jest funkcja aplikacji ani endpoint backendu. Serwer community nie uruchamia importera, tylko wgrywa gotowy seed.
- To nie jest scraper stron HTML. Dane pobieramy wyłącznie z publicznych zapytań (SPARQL) i repozytoriów git udostępnionych na otwartej licencji.
- Nie pobieramy PDF-ów z dokumentacją. Zapisujemy tylko linki.

**Ustalenia zespołu:**

| Kwestia | Decyzja |
|---|---|
| Informacja o źródle | wariant A: kolumny `source` i `source_url` w `components` |
| Weryfikacja | zaimportowane rekordy mają `is_verified = TRUE` |
| Język opisów | angielski; tłumaczenie do rozważenia później |
| iFixit | nie (licencja NC) |
| Biblioteki KiCad (CC-BY-SA 4.0) | tak; baza komponentów udostępniana na CC-BY-SA 4.0 (sekcja 3) |
| Wspólny słownik kategorii (seedy, VLM, LLM) | 21 kategorii, zapisany w `DB.md` |

---

## 2. Źródła

| Źródło | Licencja | Status | Co daje |
|---|---|---|---|
| Wikidata (SPARQL) | CC0 | ✅ zatwierdzone | popularne układy z producentem, linki do stron producenta; setki rekordów |
| KiCad `kicad-symbols` | CC-BY-SA 4.0 | ✅ zatwierdzone | tysiące części z opisem, słowami kluczowymi i linkiem do datasheetu |

Odrzucone źródła i powody:

- **AllDatasheet, LCSC/JLCPCB, katalogi producentów, bazy kodów SMD:** brak otwartej licencji. Hurtowe pobieranie narusza prawo sui generis do baz danych (UE).
- **DigiKey, Mouser, Nexar/Octopart API:** warunki API nie pozwalają budować z nich własnej, redystrybuowanej bazy.
- **iFixit:** licencja CC BY-NC-SA.

---

## 3. Licencje i ich konsekwencje

### Wikidata (CC0)

Brak obowiązków. Źródło mimo to wymieniamy w `ATTRIBUTION.md` dla przejrzystości.

### KiCad (CC-BY-SA 4.0): obowiązki

Wyjątek KiCada zwalnia z licencji tylko projekty PCB zrobione z symboli. Nie zwalnia kopiowania samych danych bibliotek. KiCad wymaga, by redystrybuowane zbiory miały tę samą licencję i zachowały informacje o autorstwie.

Zespół zaakceptował KiCad. Oznacza to dla nas:

1. **Uznanie autorstwa.** Każda paczka offline i każdy eksport bazy zawiera `ATTRIBUTION.md`, a aplikacja ma ekran „Źródła danych”. Treść:
   - autor (KiCad Library Team),
   - licencja z linkiem do niej,
   - link do repozytorium w użytej wersji (tag),
   - informacja, że dane zmieniliśmy (normalizacja, kategorie, skracanie pól).
2. **Share-alike.** Baza komponentów jako zbiór jest udostępniana na CC-BY-SA 4.0. Licencja nie obejmuje reszty aplikacji (kod, forum, ogłoszenia, zdjęcia).
3. **Bez dodatkowych ograniczeń.** Nie możemy ograniczać dalszego kopiowania bazy komponentów ani regulaminem, ani technicznie, np. szyfrowaniem paczek.
4. **Wpisy użytkowników.** Przyszły regulamin powinien mówić, że komponenty dodane przez użytkowników też są publikowane na CC-BY-SA 4.0, tak jak na Wikipedii.
5. **Tłumaczenia.** Przetłumaczone opisy też są na CC-BY-SA.

---

## 4. Zmiany w bazie (wariant A)

W `db/schema.sql`, tabela `components`:

```sql
source      VARCHAR(50)   NOT NULL DEFAULT 'user',
source_url  VARCHAR(2048) NULL,
```

| Wartość `source` | Znaczenie | Licencja wynikająca ze źródła |
|---|---|---|
| `user` | dodane przez użytkownika w aplikacji (domyślne) | wg regulaminu |
| `manual` | ręczne seedy zespołu (`seed.sql`, `seed2.sql`) | wg regulaminu |
| `wikidata` | import z Wikidata | CC0 |
| `kicad` | import z bibliotek KiCad | CC-BY-SA 4.0 |

- `source_url` to link do konkretnego rekordu w źródle, np. `https://www.wikidata.org/wiki/Q…` albo plik `.kicad_sym` w repozytorium KiCad pod konkretnym tagiem.
- Licencji nie zapisujemy w każdym wierszu. Wynika ona ze `source`, a mapowanie `source → licencja` jest w `ATTRIBUTION.md` i w kodzie backendu.
- Typ to `VARCHAR`, a nie `ENUM`, żeby nowe źródło nie wymagało zmiany schematu.
- Do zrobienia:
  - opisać nowe kolumny w `DB.md`,
  - dopisać `source = 'manual'` w listach kolumn `INSERT INTO components` w `seed.sql` i `seed2.sql`,
  - postawić bazę od nowa (`docker compose down -v && docker compose up`), zgodnie z zasadą „bez migracji”.
- Kod backendu (`mariadb_catalog.py`) czyta wybrane kolumny, więc nowe kolumny go nie psują. Ewentualne pokazanie źródła w API to osobne zadanie.

---

## 5. Architektura narzędzia

```
tools/component_importer/
  pyproject.toml            # osobny projekt uv (Python 3.12), nie zależy od backend/
  importer/
    cli.py                  # uruchomienie: uv run importer --sources wikidata,kicad --out ...
    record.py               # ComponentRecord: part_number, name, manufacturer, category,
                            #   description, manufacturer_doc_url, source, source_url
    sources/
      base.py               # interfejs Source: NAME, LICENSE, ATTRIBUTION, fetch(), parse()
      wikidata.py
      kicad.py
    normalize.py            # aliasy producentów, mapowanie kategorii, przycięcie i walidacja pól
    dedup.py                # łączenie rekordów z wielu źródeł
    export_sql.py           # generowanie seeda SQL z bezpiecznym escapowaniem
    attribution.py          # generowanie ATTRIBUTION.md
  tests/                    # pytest, syntetyczne fixture'y, bez sieci
  cache/                    # surowe pobrane dane (w .gitignore)
```

### Przepływ

```mermaid
flowchart LR
    W["Wikidata SPARQL"] --> P["parse()"]
    K["kicad-symbols<br/>(tag release'u)"] --> P
    P --> N["normalize"]
    N --> D["dedup"]
    D --> S["db/seed_components_import.sql"]
    D --> A["db/ATTRIBUTION.md"]
```

### Mapowanie na `components`

| Kolumna | Wikidata | KiCad |
|---|---|---|
| `part_number` | etykieta / alias elementu (do potwierdzenia w etapie 3) | `Value` symbolu po oczyszczeniu (patrz niżej) |
| `name` | etykieta angielska lub opis skrócony | pierwszy człon `Description` (do pierwszego przecinka) |
| `manufacturer` | P176 (producent), znormalizowany | z nazwy biblioteki (np. `MCU_Microchip_*` → Microchip), inaczej `NULL` |
| `category` | z klasy elementu (P31), mapowanie | z nazwy biblioteki, mapowanie |
| `description` | opis angielski | `Description` + słowa kluczowe |
| `manufacturer_doc_url` | P856 (oficjalna strona) | pole `Datasheet`, tylko z domen producentów |
| `alldatasheet_url` | `NULL` | `NULL` |
| `source` / `source_url` | `wikidata` / URL elementu | `kicad` / URL pliku pod tagiem |
| `is_verified` | `TRUE` | `TRUE` |
| `created_by` | użytkownik `system` | jw. |

### Zasady szczegółowe

- **Kategorie** zostają **po polsku**. Kategoria jest wartością ze słownika, a nie opisem, więc nie łamie decyzji o angielskich opisach.
  - Na start importer używa słownika z obecnych seedów: `zasilanie`, `wzmacniacz`, `układ scalony`, `mikrokontroler`, `interfejs`, `procesor`, `moduł radiowy`, `czujnik`, `pamięć`, `tranzystor`, `audio`, `dioda`.
  - Ten słownik **nie pokrywa się** z `CATEGORY_HINTS` w `backend/app/modules/identification/ai/prompts.py`. W VLM są m.in. `regulator napięcia`, `moduł`, `kondensator`, `rezystor`, `złącze`, `wyświetlacz`, a nie ma np. `zasilanie`, `interfejs`, `procesor`.
  - **Do decyzji zespołu:** jedna wspólna lista kategorii dla seedów, importera, promptu VLM i filtrów LLM. Importer trzyma mapowanie w jednym pliku (`normalize.py`), więc zmiana listy oznacza tylko ponowne wygenerowanie seeda. Promptu VLM importer nie zmienia; to zadanie osoby odpowiedzialnej za moduł identyfikacji.
  - Część niezmapowana dostaje `układ scalony` albo `NULL`.
- **Producenci:** tabela aliasów (`TI` / `Texas Instruments`, `ST` / `STMicroelectronics`, `Microchip` / `Atmel`…), zgodna z pisownią z istniejących seedów.
- **Filtr KiCad.** Pomijamy symbole ogólne:
  - biblioteki `Device`, `power`, `Connector*`, `Mechanical`, `Switch`, `Jumper`, `Graphic`, `Simulation_SPICE` i podobne,
  - symbole bez konkretnego oznaczenia (np. `R`, `C`, `LED`).

  Symbole pochodne (`extends`) traktujemy jako osobne części z opisem dziedziczonym po rodzicu.
- **Oczyszczanie `Value` z KiCad.** Backend (`mariadb_catalog.py`) dopasowuje `part_number` dokładnie (`part_number = %s`), więc oznaczenie musi wyglądać tak, jak na obudowie albo w katalogu producenta:
  - Usuwamy sufiksy obudów dodane przez KiCad po podkreślniku, np. `LM7805_TO220` → `LM7805`. Jeśli po oczyszczeniu dwa symbole dają to samo oznaczenie, łączymy je w jeden rekord.
  - Oznaczenia ze znakami wieloznacznymi KiCad (np. `STM32F103C8Tx`) zostawiamy bez zmian. Nie zgadujemy pełnego oznaczenia.
  - Sufiksy będące częścią oznaczenia producenta (np. `ATmega328P-AU`) zostają.
  - Testy jednostkowe obejmują każdą regułę na przykładach.
  - Poza zakresem importera, jako rekomendacja dla modułu identyfikacji: dopasowanie znormalizowane lub prefiksowe w katalogu, żeby `STM32F103C8T6` z obudowy trafiało w `STM32F103C8Tx`.
- **Pole `Datasheet` z KiCad:**
  - Wartość `~` (brak datasheetu) mapujemy na `NULL`.
  - Link przyjmujemy jako `manufacturer_doc_url` tylko z **białej listy domen producentów**, budowanej razem z tabelą aliasów producentów (np. `ti.com`, `st.com`, `microchip.com`, `onsemi.com`, `analog.com`, `nxp.com`).
  - Wszystko inne dostaje `NULL`: agregatory, sklepy i dystrybutorzy (Mouser, DigiKey, Farnell, LCSC, SparkFun, Adafruit), wiki, GitHub.
- **`alldatasheet_url` zostaje `NULL`.** Backend sam generuje link wyszukiwania AllDatasheet jako fallback (`doc_source = "alldatasheet_search"`). Wypełniona kolumna oznaczałaby konkretny, sprawdzony link (`doc_source = "alldatasheet"`), więc wpisanie tam linku wyszukiwania błędnie podniosłoby jego status i powiększyło seed oraz paczki.
- **Linki do dokumentacji:** tylko `http(s)`, maks. 2048 znaków. Odrzucamy domeny agregatorów (alldatasheet, datasheetspdf itp.), bo `manufacturer_doc_url` ma wskazywać producenta. Linków nie sprawdzamy masowo zapytaniami do stron producentów.
- **Długości pól** zgodne ze schematem (`part_number` 100, `name` / `manufacturer` 255, `category` 100). Za długie wartości przycinamy, a puste odrzucamy (`part_number` i `name` są `NOT NULL`).
- **Deduplikacja:**
  - Klucz to `(part_number, manufacturer)`, porównywany bez wielkości liter i białych znaków.
  - Gdy ta sama część występuje w obu źródłach, wygrywa rekord z dokumentacją producenta, potem bogatszy opis. W zapisie zostaje jedno `source`, to bardziej restrykcyjne (`kicad` przed `wikidata`), żeby nie zaniżyć wymagań licencyjnych.
  - Indeks `ix_components_part` nie jest unikalny, więc seed wstawia rekordy przez `INSERT … SELECT … WHERE NOT EXISTS` (z porównaniem `<=>` dla `NULL`). Dzięki temu nie dubluje części z ręcznych seedów i można go wgrać ponownie.
  - **Rekord bez producenta** (`manufacturer = NULL`) wstawiamy tylko wtedy, gdy w bazie nie ma **żadnego** rekordu o tym `part_number`, z producentem czy bez. Inaczej np. `(NE555, NULL)` z KiCad dublowałby ręczne `(NE555, Texas Instruments)`. Ta sama reguła obowiązuje między źródłami w `dedup.py`.
- **Seed SQL:**
  - Ma nagłówek, transakcję i `SET @sys = (SELECT id FROM users WHERE username = 'system')`, jak w `seed2.sql`.
  - Escapowanie obsługuje `'` i `\` (MariaDB traktuje backslash jako znak ucieczki).
  - Testy obejmują apostrofy, backslashe i znaki Unicode.
- **Kolejność wgrywania:** nowy seed idzie po `seed2.sql`. Dopisujemy go do listy w `DB.md`.
- **Wygenerowany seed commitujemy do repo,** żeby serwery community nie musiały uruchamiać importera. Wersja źródła (tag KiCad, data zapytania Wikidata) jest zapisana w nagłówku seeda i w `ATTRIBUTION.md`, więc wynik da się odtworzyć.

### Kultura pobierania

- Ogólny User-Agent z nazwą projektu i linkiem do repozytorium, bez danych osobowych. Wymaga tego polityka Wikidata.
- Wikidata: kilka zapytań SPARQL z limitem tempa i ponowieniem przy kodzie 429.
- KiCad: pojedyncze `git clone --depth 1 --branch <tag>`, bez zapytań do strony.
- Surowe dane w `cache/`, więc ponowne uruchomienie nie pobiera ich od nowa.
- Pobrane dane traktujemy jako niezaufane. Parsujemy je bez wykonywania czegokolwiek z repozytorium i walidujemy przed zapisem.

---

## 6. Etapy

### Etap 0: decyzje
- [x] Wariant A dla źródła, `is_verified = TRUE`, opisy po angielsku, bez iFixit.
- [x] Zgoda na CC-BY-SA 4.0 dla bazy komponentów (KiCad).
- [x] Wspólny słownik kategorii.

### Etap 1: schemat
- [ ] `source` i `source_url` w `db/schema.sql` oraz opis w `DB.md`.
- [ ] `source = 'manual'` w `seed.sql` i `seed2.sql`.
- [ ] Postawienie bazy od nowa i wgranie wszystkich seedów bez błędów.
- [ ] Testy backendu (`cd backend && uv run pytest`) dalej przechodzą.

### Etap 2: szkielet importera
- [ ] Projekt `tools/component_importer/` (uv), `ComponentRecord`, interfejs `Source`.
- [ ] `normalize.py` ze słownikiem kategorii, aliasami producentów i białą listą domen producentów.
- [ ] `dedup.py`, `export_sql.py`, `attribution.py`.
- [ ] Testy jednostkowe na syntetycznych rekordach (escapowanie, przycinanie, deduplikacja).

### Etap 3: Wikidata
- [ ] Ustalenie klas i właściwości do zapytania (klasy układów i komponentów, P176, P856; skąd brać oznaczenie katalogowe). Sprawdzić ręcznie na kilku elementach (NE555, ATmega328P, LM317).
- [ ] `sources/wikidata.py` z cache'em i limitem tempa.
- [ ] Pierwszy seed, wgranie na lokalną bazę, ręczny przegląd próbki ok. 50 rekordów.

### Etap 4: KiCad
- [ ] Wybór i przypięcie taga release'u `kicad-symbols`.
- [ ] Parser `.kicad_sym` (S-wyrażenia), filtr bibliotek i symboli ogólnych, mapowanie biblioteka → producent / kategoria.
- [ ] Oczyszczanie `Value` (sufiksy obudów, znaki wieloznaczne) z testami.
- [ ] Pole `Datasheet`: `~` → `NULL`, biała lista domen producentów.
- [ ] Seed, przegląd próbki, `ATTRIBUTION.md` z treścią z sekcji 3.

### Etap 5: wdrożenie
- [ ] Commit wygenerowanego seeda i `ATTRIBUTION.md`, aktualizacja kolejności seedów w `DB.md`.
- [ ] Instrukcja uruchomienia importera w `tools/component_importer/README.md`.
- [ ] Przekazanie zespołom backendu i frontendu: paczki offline muszą zawierać `ATTRIBUTION.md`, a aplikacja potrzebuje ekranu „Źródła danych” (przy KiCad obowiązkowo).

---

## 7. Kryteria gotowości

- Seed wgrywa się na świeżą bazę po `seed.sql` i `seed2.sql` bez błędów, a wgrany drugi raz nie tworzy duplikatów.
- Każdy zaimportowany rekord ma `source` i `source_url`. Żaden nie pochodzi ze źródła spoza sekcji 2.
- Każdy `manufacturer_doc_url` jest linkiem `http(s)` do domeny z białej listy producentów.
- `alldatasheet_url` jest `NULL` we wszystkich zaimportowanych rekordach.
- Żaden `part_number` z rekordu bez producenta nie dubluje istniejącego rekordu.
- `ATTRIBUTION.md` zawiera wszystkie użyte źródła z licencją i wersją.
- Testy importera przechodzą bez dostępu do sieci.

---

## 8. Ryzyka

| Ryzyko | Co robimy |
|---|---|
| Wikidata ma mało elementarnych części | traktujemy ją jako uzupełnienie; główny wolumen daje KiCad |
| Błędne przypisanie producenta z nazwy biblioteki KiCad | przy braku pewności `manufacturer = NULL`; przegląd próbki przed commitem |
| Rekordy z `is_verified = TRUE` zawierają błędy | przegląd próbki w etapach 3 i 4; błędne rekordy poprawiamy w źródle importera i generujemy seed od nowa |
| Duży plik seeda | podział na kilka plików, gdy przekroczy kilka MB |
| Część z obudowy nie trafia w rekord, bo oznaczenie w bazie zawiera znak wieloznaczny KiCad | rekomendacja dla modułu identyfikacji: dopasowanie znormalizowane lub prefiksowe |
| Słownik kategorii rozjeżdża się między seedami, VLM i LLM | wspólna lista do ustalenia przez zespół; mapowanie importera w jednym pliku |
| Linki do datasheetów wygasają | poza zakresem; zgłaszają je użytkownicy, a zapasowo jest `alldatasheet_url` |
