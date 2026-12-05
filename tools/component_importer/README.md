# Importer komponentów

Generuje dane startowe bazy komponentów z otwartych źródeł:

- **Wikidata** (CC0): modele układów scalonych, procesorów i mikrokontrolerów,
- **biblioteki symboli KiCad** (CC-BY-SA 4.0): części z opisem, słowami kluczowymi i linkiem do dokumentacji producenta.

Wynik:

- `db/seed_components_import.sql`: seed wgrywany ręcznie po `db/seed2.sql`,
- `db/ATTRIBUTION.md`: uznanie autorstwa, dołączane do paczek offline.

Plan, decyzje licencyjne i zasady: `docs/importer/plan.md`.

## Uruchomienie

```bash
cd tools/component_importer
uv sync
uv run importer                       # pobiera źródła do cache/ i generuje seed
uv run importer --offline             # tylko z cache, bez sieci
uv run importer --sources wikidata    # wybrane źródła
uv run pytest                         # testy, bez sieci
```

Opcje:

- `--kicad-tag 10.0.8`: wersja `kicad-symbols`,
- `--wikidata-snapshot RRRR-MM-DD`: użycie wcześniejszego zapytania z cache,
- `--out`, `--attribution`: ścieżki wyników.

Surowe dane trafiają do `cache/` (w `.gitignore`):

- klon `kicad-symbols` pod podanym tagiem,
- odpowiedź SPARQL z Wikidata z datą w nazwie pliku.

Narzędzie nie pobiera niczego więcej. Nie scrapuje stron i nie pobiera PDF-ów.

## Wgranie do bazy

Kolejność seedów jest w `DB.md`. Na bazę postawioną od nowa:

```bash
docker compose exec -T db sh -c 'mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"' < db/seed_components_import.sql
```

Właściwości seeda:

- **Tylko nowe części.** Seed pomija części, które już są w bazie (ten sam producent albo rekord bez producenta), więc można go wgrać ponownie.
- **Zaufanie.** Kolumny zaufania (`trust_points`) nie są podawane, więc rekordy startują od 0.
- **Wymagania.** Seed potrzebuje kolumn `components.source` i `components.source_url` oraz użytkownika `system` z `db/seed.sql`.

## Jak działa

1. **Źródła** (`importer/sources/`) zamieniają surowe dane na `ComponentRecord`:
   - KiCad: parser S-wyrażeń plików `.kicad_sym`,
   - Wikidata: wynik SPARQL.
2. **`normalize.py`** czyści i waliduje pola:
   - oznaczenia: sufiksy obudów KiCad (`LM7805_TO220` → `LM7805`), symbole wielowariantowe (`STM32F031F_4-6_Px` → dwie części), odrzucenie symboli ogólnych (`Q_NPN_EBC`, `Conn_01x02`),
   - linki do dokumentacji tylko z białej listy domen producentów (`manufacturers.py`); sklepy, dystrybutorzy i agregatory odpadają, `~` → `NULL`,
   - kategorie tylko ze słownika z `DB.md` (`categories.py`).
3. **`dedup.py`** łączy duplikaty po `(part_number, manufacturer)`. Rekord bez producenta zostaje tylko wtedy, gdy nie ma tej części z producentem.
4. **`export_sql.py`** i **`attribution.py`** zapisują wyniki.

## Zmiana słownika kategorii lub producentów

- Mapowania są w `importer/categories.py` (biblioteki KiCad i klasy Wikidata → kategoria) oraz w `importer/manufacturers.py` (domeny, biblioteki i aliasy → producent).
- Po zmianie uruchom importer ponownie (`--offline` wystarczy) i zacommituj nowy seed.
