# Baza danych (MariaDB)

Projekt schematu na podstawie `PLAN.md`. Miejsca oznaczone **[do decyzji]** to otwarte kwestie struktury bazy, do ustalenia przed implementacją.

## Konwencje

- Silnik InnoDB, kodowanie `utf8mb4`.
- Klucz główny: `id BIGINT UNSIGNED AUTO_INCREMENT`.
- Nazwy tabel i kolumn po angielsku, `snake_case`, tabele w liczbie mnogiej.
- `created_at` / `updated_at` jako `DATETIME`, ustawiane automatycznie.
- Dane pobierane do paczek offline (`components`, `devices`, `instructions` i ich tabele powiązane) mają `updated_at` i `deleted_at` (miękkie usuwanie). Dzięki temu paczka może pobrać tylko zmiany od ostatniej wersji, łącznie z usunięciami.

## Uruchomienie

- Każdy community serwer stawia się tak samo, bez migracji.
- Cały schemat w jednym pliku `db/schema.sql`, montowanym w kontenerze MariaDB do `/docker-entrypoint-initdb.d/`. MariaDB wykonuje go automatycznie przy pierwszym starcie (pusty wolumen).
- Zmiana schematu: poprawić `db/schema.sql`, usunąć wolumen i postawić bazę od nowa (`docker compose down -v && docker compose up`). Dane z bazy wtedy znikają.
- Dane startowe: `db/seed.sql`, wgrywane ręcznie na postawioną bazę (`docker compose exec -T db sh -c 'mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"' < db/seed.sql`), potem w kolejności: `seed2.sql`, `seed_components_import.sql`, `seed_users.sql`, `seed_content.sql`, `seed_photos.sql`, `seed_listing_photos.sql`. Na bazie, na którą wgrano kiedyś `seed_images.sql` (zastępcze karty „brak zdjęcia”, już usunięte), raz uruchomić `db/remove_placeholder_images.sql`.

## Diagram

```mermaid
erDiagram
    users ||--o{ components : "dodaje"
    users ||--o{ devices : "dodaje"
    users ||--o{ instructions : "pisze"
    users ||--o{ inventory_items : "ma w zapasie"
    users ||--o{ listings : "wystawia"
    users |o--o{ listings : "kupuje"
    users ||--o{ forum_threads : "zakłada"
    users ||--o{ forum_posts : "pisze"

    devices ||--o{ device_components : "zawiera"
    devices ||--o{ device_trade_names : "nazwy handlowe"
    devices ||--o{ device_eans : "kody EAN"
    components ||--o{ device_components : "występuje w"

    instructions ||--o{ instruction_components : "wymaga"
    components ||--o{ instruction_components : "potrzebny do"

    components |o--o{ inventory_items : ""
    devices |o--o{ inventory_items : ""

    components |o--o{ listings : ""
    devices |o--o{ listings : ""

    forum_threads ||--o{ forum_posts : "zawiera"
    users ||--o{ point_events : "zdobywa"
    inventory_items |o--o{ faults : "usterki"
    listings |o--o{ faults : "usterki"
    components |o--o{ faults : "uszkodzony element"
    users ||--o{ content_votes : "głosuje"
    users ||--o{ images : "wrzuca"
    components ||--o{ price_stats : "mediana cen"
    devices ||--o{ price_stats : "mediana cen"
    listings ||--o{ messages : "czat"
    users ||--o{ messages : "pisze"
```

## Tabele

### `users`

Użytkownicy.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `username` | VARCHAR(50) | UNIQUE |
| `email` | VARCHAR(255) | UNIQUE |
| `password_hash` | VARCHAR(255) | |
| `points` | INT UNSIGNED | domyślnie 0, suma z `point_events` trzymana dla szybkiego odczytu |
| `created_at` | DATETIME | |

### `components`

Baza komponentów. Uzupełniana także przez użytkowników.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `part_number` | VARCHAR(100) | oznaczenie, np. `NE555` |
| `name` | VARCHAR(255) | |
| `manufacturer` | VARCHAR(255) | NULL |
| `category` | VARCHAR(100) | NULL, wartość ze słownika kategorii (niżej) |
| `description` | TEXT | NULL |
| `manufacturer_doc_url` | VARCHAR(2048) | NULL, dokumentacja od producenta (priorytet) |
| `alldatasheet_url` | VARCHAR(2048) | NULL, zapasowe źródło, tylko podgląd |
| `source` | VARCHAR(50) | domyślnie `user`; skąd pochodzi rekord: `user`, `manual`, `wikidata`, `kicad` |
| `source_url` | VARCHAR(2048) | NULL, link do rekordu w źródle (dla importów) |
| `trust_points` | INT UNSIGNED | domyślnie 0, punkty zaufania: suma wag głosów z `content_votes` |
| `created_by` | BIGINT UNSIGNED | FK → `users.id` |
| `created_at`, `updated_at`, `deleted_at` | DATETIME | `deleted_at` NULL |

Indeks: `(part_number, manufacturer)`.

**Źródło i licencja.** Licencja rekordu wynika z `source`: `wikidata` to CC0, `kicad` to CC-BY-SA 4.0 (biblioteki KiCad), `user` i `manual` to wkład społeczności i zespołu. Baza komponentów jako zbiór jest udostępniana na CC-BY-SA 4.0. Pełne uznanie autorstwa jest w `db/ATTRIBUTION.md`, dołączanym do paczek offline. Szczegóły: `docs/importer/plan.md`.

**Słownik kategorii.** `category` przyjmuje tylko wartości z tej listy (pilnuje backend i formularze, nie baza): `mikrokontroler`, `procesor`, `pamięć`, `wzmacniacz`, `zasilanie`, `interfejs`, `audio`, `moduł radiowy`, `układ scalony`, `tranzystor`, `dioda`, `kondensator`, `rezystor`, `cewka`, `transformator`, `przekaźnik`, `czujnik`, `wyświetlacz`, `złącze`, `silnik`, `moduł`. Tę samą listę używa prompt VLM (`CATEGORY_HINTS`) i importer.

### `devices`

Urządzenia (elektrośmieci), np. stary sprzęt muzyczny.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `manufacturer` | VARCHAR(255) | |
| `model` | VARCHAR(255) | oznaczenie modelu producenta |
| `category` | VARCHAR(100) | NULL, np. wzmacniacz, magnetofon |
| `description` | TEXT | NULL |
| `manufacturer_doc_url` | VARCHAR(2048) | NULL, dokumentacja od producenta |
| `trust_points` | INT UNSIGNED | domyślnie 0, punkty zaufania: suma wag głosów z `content_votes` |
| `created_by` | BIGINT UNSIGNED | FK → `users.id` |
| `created_at`, `updated_at`, `deleted_at` | DATETIME | `deleted_at` NULL |

Indeks: `UNIQUE (manufacturer, model)`.

### `device_trade_names`

Nazwy handlowe urządzenia. Jedno urządzenie może mieć kilka (np. różne rynki).

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `device_id` | BIGINT UNSIGNED | FK → `devices.id` |
| `trade_name` | VARCHAR(255) | |
| `updated_at`, `deleted_at` | DATETIME | do synchronizacji paczek |

Indeksy: `UNIQUE (device_id, trade_name)`, `(trade_name)` do wyszukiwania.

### `device_eans`

Kody EAN urządzenia. Jedno urządzenie może mieć kilka (np. warianty, kolory).

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `device_id` | BIGINT UNSIGNED | FK → `devices.id` |
| `ean` | CHAR(13) | kod EAN-13 |
| `updated_at`, `deleted_at` | DATETIME | do synchronizacji paczek |

Indeksy: `UNIQUE (device_id, ean)`, `(ean)` do wyszukiwania. Indeks na samym `ean` nie jest unikalny, bo ten sam kod może zostać błędnie przypisany przez różnych użytkowników do różnych urządzeń.

### `device_components`

Jakie komponenty są w urządzeniu. Potrzebne do „wpisuję model urządzenia” oraz do sprawdzania, co da się zrobić z zapasu.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `device_id` | BIGINT UNSIGNED | FK → `devices.id`, część PK |
| `component_id` | BIGINT UNSIGNED | FK → `components.id`, część PK |
| `quantity` | INT UNSIGNED | domyślnie 1 |
| `updated_at`, `deleted_at` | DATETIME | do synchronizacji paczek |

### `instructions`

Instrukcje do craftowania, pisane przez użytkowników (część „Społeczność”).

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `title` | VARCHAR(255) | |
| `content` | MEDIUMTEXT | treść w Markdown |
| `author_id` | BIGINT UNSIGNED | FK → `users.id` |
| `created_at`, `updated_at`, `deleted_at` | DATETIME | `deleted_at` NULL |

### `instruction_components`

Komponenty potrzebne do instrukcji. Na tej podstawie aplikacja pokazuje, co da się zrobić z zapasu i czego brakuje.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `instruction_id` | BIGINT UNSIGNED | FK → `instructions.id`, część PK |
| `component_id` | BIGINT UNSIGNED | FK → `components.id`, część PK |
| `quantity` | INT UNSIGNED | domyślnie 1 |
| `updated_at`, `deleted_at` | DATETIME | do synchronizacji paczek |

### `inventory_items`

Własny zapas użytkownika: luźne komponenty albo całe urządzenia.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `user_id` | BIGINT UNSIGNED | FK → `users.id` |
| `component_id` | BIGINT UNSIGNED | NULL, FK → `components.id` |
| `device_id` | BIGINT UNSIGNED | NULL, FK → `devices.id` |
| `quantity` | INT UNSIGNED | domyślnie 1 |
| `is_public` | BOOLEAN | domyślnie TRUE; FALSE = pozycja widoczna tylko dla właściciela |
| `created_at`, `updated_at` | DATETIME | |

Ograniczenie: dokładnie jedno z `component_id` / `device_id` jest ustawione (`CHECK`).
Urządzenie w zapasie liczy się jako zestaw jego komponentów (przez `device_components`).

### `listings`

Ogłoszenia: jedna wspólna tabela dla mapy („oddam / szukam”) i marketu („sprzedam / wymienię”). Na mapie pokazywane są ogłoszenia z lokalizacją.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `user_id` | BIGINT UNSIGNED | FK → `users.id` |
| `type` | ENUM(`give`, `seek`, `sell`, `trade`) | oddam / szukam / sprzedam / wymienię |
| `title` | VARCHAR(255) | |
| `description` | TEXT | NULL |
| `component_id` | BIGINT UNSIGNED | NULL, FK → `components.id` |
| `device_id` | BIGINT UNSIGNED | NULL, FK → `devices.id` |
| `price` | DECIMAL(10,2) | NULL, tylko dla `sell` |
| `latitude` | DECIMAL(9,6) | NULL |
| `longitude` | DECIMAL(9,6) | NULL |
| `is_active` | BOOLEAN | domyślnie TRUE |
| `trust_points` | INT UNSIGNED | domyślnie 0, punkty zaufania: suma wag głosów z `content_votes` |
| `sold_price` | DECIMAL(10,2) | NULL, cena faktycznej sprzedaży, wpisywana przez sprzedającego przy oznaczeniu jako sprzedane; przy oddaniu za darmo (`give`) 0 |
| `buyer_id` | BIGINT UNSIGNED | NULL, FK → `users.id`, kupujący; wskazywany przy oznaczeniu jako sprzedane |
| `sold_at` | DATETIME | NULL, kiedy sprzedano; ustawienie go zamyka ogłoszenie (`is_active` = FALSE) |
| `created_at`, `updated_at` | DATETIME | |

### `faults`

Usterki konkretnego egzemplarza: w moim urządzeniu coś nie działa (np. w wystawianym laptopie uszkodzone GPU). Przypisane do pozycji w zapasie albo do ogłoszenia, nie do modelu urządzenia.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `inventory_item_id` | BIGINT UNSIGNED | NULL, FK → `inventory_items.id` |
| `listing_id` | BIGINT UNSIGNED | NULL, FK → `listings.id` |
| `component_id` | BIGINT UNSIGNED | NULL, FK → `components.id`, uszkodzony element, jeśli jest w bazie |
| `description` | TEXT | opis usterki, np. „uszkodzone GPU” |
| `created_at` | DATETIME | |

Ograniczenie: dokładnie jedno z `inventory_item_id` / `listing_id` jest ustawione (`CHECK`).

### `forum_threads`

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `author_id` | BIGINT UNSIGNED | FK → `users.id` |
| `title` | VARCHAR(255) | |
| `created_at` | DATETIME | |

### `forum_posts`

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `thread_id` | BIGINT UNSIGNED | FK → `forum_threads.id` |
| `author_id` | BIGINT UNSIGNED | FK → `users.id` |
| `content` | TEXT | |
| `created_at`, `updated_at` | DATETIME | |

### `point_events`

Historia zdobytych punktów. Pozwala sprawdzić, za co użytkownik dostał punkty, i przeliczyć `users.points` od nowa.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `user_id` | BIGINT UNSIGNED | FK → `users.id` |
| `action` | ENUM(`instruction_added`, `component_added`, `device_added`, `doc_added`, `forum_post_added`, `listing_added`, `item_sold`, `item_bought`) | za co |
| `ref_id` | BIGINT UNSIGNED | NULL, id dodanego rekordu |
| `points` | INT UNSIGNED | ile punktów; usunięcie treści nie odbiera punktów |
| `created_at` | DATETIME | |

Poziom nie jest zapisywany w bazie: backend wylicza go z `users.points` według progów.

Punkty za `item_sold` dostaje sprzedający, za `item_bought` kupujący (`listings.buyer_id`).

### `price_stats`

Okresowo przeliczane mediany cen sprzedaży.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `item_type` | ENUM(`component`, `device`) | czego dotyczy |
| `item_id` | BIGINT UNSIGNED | id z `components` albo `devices` |
| `period` | ENUM(`week`, `month`, `all`) | okres |
| `median_price` | DECIMAL(10,2) | NULL, gdy w okresie nie było sprzedaży |
| `sales_count` | INT UNSIGNED | z ilu sprzedaży policzono medianę |
| `computed_at` | DATETIME | kiedy ostatnio przeliczono |

Indeks: `UNIQUE (item_type, item_id, period)`. Przeliczenie nadpisuje wiersz (`INSERT ... ON DUPLICATE KEY UPDATE`).

Tutaj `item_type` + `item_id` zamiast dwóch kluczy obcych jak w innych tabelach, bo indeks unikalny w MariaDB nie pilnuje unikalności, gdy kolumna ma NULL. Wada: brak klucza obcego, więc spójność pilnuje backend.

### `content_votes`

Punkty zaufania: społeczność potwierdza treści głosami. Waga głosu zależy od poziomu głosującego, ale ma górny limit, żeby nikt nie miał przewagi nad resztą (aplikacja działa w duchu socjalistycznym). Treść nie ma jednego progu weryfikacji; z punktów zaufania backend wylicza jej rangę zaufania. Wszystkie treści są widoczne niezależnie od rangi.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `user_id` | BIGINT UNSIGNED | FK → `users.id`, kto głosuje |
| `item_type` | ENUM(`component`, `device`, `listing`) | czego dotyczy |
| `item_id` | BIGINT UNSIGNED | id głosowanego rekordu |
| `weight` | TINYINT UNSIGNED | waga głosu w chwili oddania: poziom głosującego, ograniczony limitem |
| `created_at` | DATETIME | |

Indeks: `UNIQUE (user_id, item_type, item_id)`, jeden użytkownik głosuje na daną treść raz.

Głosowane są: `components`, `devices`, `listings`. Te tabele mają kolumnę `trust_points` (suma wag głosów, trzymana dla szybkiego odczytu), a `content_votes.item_type` to ENUM(`component`, `device`, `listing`).

Waga zapisywana jest w chwili głosowania, więc późniejszy awans głosującego nie zmienia już oddanych głosów. Limit wagi i progi rang zaufania są w konfiguracji backendu, nie w bazie.

### `images`

Zdjęcia przechowywane bezpośrednio w bazie. Dzięki temu cała zawartość serwera (z obrazkami) jest w MariaDB, a eksport bazy obejmuje wszystko.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `item_type` | ENUM(`component`, `device`, `listing`, `instruction`, `user`) | czego dotyczy zdjęcie; `user` to zdjęcie profilowe |
| `item_id` | BIGINT UNSIGNED | id rekordu |
| `data` | MEDIUMBLOB | plik zdjęcia, do 16 MB |
| `mime_type` | VARCHAR(50) | np. `image/jpeg` |
| `source_url` | VARCHAR(2048) | NULL, skąd pochodzi zdjęcie (dla zdjęć z wolnych licencji) |
| `author` | VARCHAR(255) | NULL, autor zdjęcia |
| `license` | VARCHAR(100) | NULL, licencja, np. `CC BY-SA 4.0` |
| `uploaded_by` | BIGINT UNSIGNED | FK → `users.id` |
| `created_at`, `updated_at`, `deleted_at` | DATETIME | do synchronizacji paczek |

Indeks: `(item_type, item_id)`.

Zdjęcie profilowe: `item_type = 'user'`, `item_id` = `users.id`; aktualne jest najnowsze. Na bazie sprzed tej zmiany raz uruchomić `db/add_user_images.sql`.

`max_allowed_packet` w MariaDB musi być większy niż największe zdjęcie (ustawiane w `docker-compose.yml`). Backend powinien zmniejszać zdjęcia przed zapisem, żeby baza i paczki nie puchły.

### `messages`

Czat przy ogłoszeniu, jak na OLX. Rozmowa to ogłoszenie i dwie osoby: wystawiający i zainteresowany. Bez osobnej tabeli rozmów, rozmowa wynika z `(listing_id, sender_id, recipient_id)`.

| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | BIGINT UNSIGNED | PK |
| `listing_id` | BIGINT UNSIGNED | FK → `listings.id`, ON DELETE CASCADE |
| `sender_id` | BIGINT UNSIGNED | FK → `users.id`, nadawca |
| `recipient_id` | BIGINT UNSIGNED | FK → `users.id`, odbiorca; CHECK: inny niż nadawca |
| `body` | TEXT | treść |
| `read_at` | DATETIME | NULL, dopóki odbiorca nie otworzy rozmowy |
| `created_at` | DATETIME | |

Indeksy: `(listing_id, sender_id, recipient_id)`, `(recipient_id, read_at)` dla nieprzeczytanych, `(sender_id)`.

Wiadomości są prywatne: nie trafiają do paczek do pracy lokalnej.

## Wycena

Cenę ustala wolny rynek, więc nie ma tabeli z cenami. Automatyczna wycena jest wyliczana przez backend z istniejących tabel:

- **Podaż**: liczba użytkowników mających element w `inventory_items` oraz aktywne `listings` typu `give`, `sell`, `trade`.
- **Popyt**: aktywne `listings` typu `seek`.
- **Ceny z rynku**: przede wszystkim `listings.sold_price` (faktyczne ceny sprzedaży), pomocniczo `listings.price` z aktywnych ogłoszeń `sell`.

### Mediany cen

Dla każdego komponentu i urządzenia liczona jest mediana cen sprzedaży (`listings.sold_price`, według `sold_at`). Oddania za darmo (`give` z `sold_price` = 0) też się liczą: gdy dużo osób oddaje coś za darmo, mediana spada.

- ogólna (cała historia),
- z ostatniego miesiąca,
- z ostatniego tygodnia.

Mediana zamiast średniej, bo jedna zawyżona lub zaniżona sprzedaż jej nie przesuwa. Porównanie okresów pokazuje, jak zmienia się cena.

Mediany liczone są okresowo przez zadanie w tle w backendzie (funkcją `MEDIAN()` w MariaDB) i zapisywane w tabeli `price_stats`. Aplikacja odczytuje gotowe wartości, więc zapytania nie obciążają backendu.

## Czego schemat celowo nie obejmuje

- **Asystent AI**: na razie bez tabel (funkcja opcjonalna, odłożona).
