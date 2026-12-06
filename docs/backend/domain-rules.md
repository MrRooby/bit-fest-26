# Reguły domenowe

Opis tego, co robi kod. Wartości liczbowe pochodzą z `core/config.py` i można je zmienić zmiennymi środowiskowymi.

## Punkty i poziomy (`core/points.py`)

- `award(db, user_id, action, ref_id)` dodaje wiersz do `point_events` i zwiększa `users.points`. Nie robi commitu: wołaj ją w tej samej transakcji co akcję, przed `db.commit()` serwisu.
- Usunięcie treści nie odbiera punktów.
- Brak endpointów zapisu punktów. Odczyt: `GET /api/users/me/points`, `GET /api/leaderboard`.

| Akcja | Punkty | Kiedy przyznawane |
|---|---|---|
| `instruction_added` | 20 | `POST /instructions` |
| `device_added` | 15 | `POST /devices` |
| `item_sold` | 10 | `POST /listings/{id}/sold`, wystawiający |
| `component_added` | 5 | `POST /components` |
| `listing_added` | 5 | `POST /listings` |
| `item_bought` | 5 | `POST /listings/{id}/sold`, kupujący / odbierający |
| `doc_added` | 3 | link do dokumentacji przy tworzeniu komponentu/urządzenia albo w PATCH, gdy wcześniej pole było puste (jeden raz na zapis, niezależnie od liczby linków) |
| `forum_post_added` | 2 | każdy nowy post, także pierwszy post nowego wątku |

Poziom: `points // LEVEL_STEP + 1` (od 1, kolejny co 100 punktów). Liczony w locie, nie jest zapisany w bazie.

## Zaufanie treści (`core/trust.py`, `modules/votes`)

- Głosować można na `component`, `device`, `listing`. Jeden głos na osobę na treść (`UNIQUE` w `content_votes`), nie na własną treść (autor: `created_by` albo `listings.user_id`).
- Waga głosu = poziom głosującego, najwyżej `VOTE_WEIGHT_CAP` (5). Waga jest zapisana w `content_votes.weight`; cofnięcie głosu odejmuje dokładnie ją (nie poniżej 0).
- Głos zmienia `trust_points` treści (blokada wiersza `FOR UPDATE`).
- Ranga wyliczana z `trust_points`, nie zapisana w bazie:

| Ranga (`trust_rank`) | Etykieta | Punkty zaufania |
|---|---|---|
| `new` | Nowe | 0–9 |
| `confirmed` | Potwierdzone | 10–49 |
| `trusted` | Zaufane | 50–99 |
| `verified` | Zweryfikowane | 100+ |

- Filtr `trust_rank` w listach (`/components`, `/listings`) oznacza rangę minimalną.
- Nie ma jednego progu „zweryfikowane”; aplikacja pokazuje rangę przy każdej treści. Ogłoszenia są zwracane niezależnie od rangi.

## Wycena (`modules/prices`)

- Mediany liczone są tylko ze sprzedaży: `listings.sold_price` z `sold_at`, przypisane do `component_id` albo `device_id` ogłoszenia.
- Okresy: `week` (7 dni), `month` (30 dni), `all`. Liczone funkcją okna `MEDIAN() OVER (PARTITION BY ...)` w MariaDB, zaokrąglone do 2 miejsc.
- Zadanie w tle (`prices/jobs.py`) przelicza raz na `PRICE_RECOMPUTE_INTERVAL_HOURS` (24 h), porcjami po `PRICE_RECOMPUTE_BATCH_SIZE` (50) przedmiotów, z przerwą `PRICE_RECOMPUTE_BATCH_PAUSE_SECONDS` (2 s). Każda porcja to osobna transakcja z `INSERT ... ON DUPLICATE KEY UPDATE` do `price_stats`.
- Przeliczane są przedmioty z co najmniej jedną sprzedażą oraz te, które już mają wiersze w `price_stats` (żeby wyzerować okres, z którego sprzedaże wypadły). Okres bez sprzedaży: `median_price = NULL`, `sales_count = 0`.
- Endpointy (`/api/prices`, szczegóły komponentu, urządzenia, ogłoszenia) tylko czytają `price_stats`. Nowa sprzedaż jest widoczna w medianie dopiero po następnym przeliczeniu.
- Oddanie za darmo: ogłoszenie `give` zamknięte przez `/sold` dostaje `sold_price = 0` i wchodzi do median, więc je zaniża.
- Podaż: liczba różnych osób z przedmiotem w publicznym zapasie (dla komponentu także w urządzeniach, które go zawierają) i liczba aktywnych ogłoszeń `give`/`sell`/`trade`. Popyt: aktywne ogłoszenia `seek`.
- W testach i przy imporcie: `recompute_prices(db, batch_size=..., pause_seconds=0, now=...)` można wywołać bezpośrednio.

## Ogłoszenia (`modules/listings`)

- Typy: `give` (oddam), `seek` (szukam), `sell` (sprzedam), `trade` (wymienię). Market i mapa to ta sama tabela.
- Przedmiot jest opcjonalny: `component_id` albo `device_id`, nie oba. Lokalizacja: oba pola `latitude`/`longitude` albo żadne.
- `price` tylko dla `sell`.
- Edytować, zamykać i dodawać usterki może tylko autor. Sprzedanego ogłoszenia nie można edytować (409).
- `DELETE /listings/{id}` tylko zamyka (`is_active = false`).
- `POST /listings/{id}/sold` działa tylko dla `sell` (wymagane `sold_price`) i `give` (cena pominięta albo 0). Ustawia `sold_price`, `buyer_id`, `sold_at`, `is_active = false` i przyznaje `item_sold` wystawiającemu oraz `item_bought` kupującemu w jednej transakcji. Kupujący musi istnieć i być inną osobą. Drugie oznaczenie → 409.
- Mapa zwraca tylko aktywne ogłoszenia z lokalizacją w prostokącie.

## Czat przy ogłoszeniach (`modules/messages`)

- Rozmowa = ogłoszenie + dwie osoby (wystawiający i zainteresowany). Brak osobnej tabeli rozmów; wynika z `(listing_id, sender_id, recipient_id)` w tabeli `messages`.
- Zainteresowany pisze zawsze do wystawiającego (pole `to` pomijane albo równe nickowi wystawiającego, inaczej 403).
- Wystawiający musi podać `to` / `with` i może tylko odpowiadać osobom, które już napisały w sprawie tego ogłoszenia (403).
- Nową rozmowę można zacząć tylko przy aktywnym ogłoszeniu (409). W istniejącej rozmowie można pisać dalej po zamknięciu.
- Otwarcie rozmowy (`GET /listings/{id}/messages`) ustawia `read_at` wiadomościom do mnie.
- Wiadomości są prywatne: nie trafiają do paczek `sync`. Nie dają punktów.

## Powiadomienia (`modules/notifications`)

`GET /api/notifications` liczy powiadomienia przy każdym zapytaniu z istniejących tabel (bez tabeli powiadomień, bez push). Aplikacja odpytuje okresowo i sama pamięta, co już obejrzała.

- `since` domyślnie `NOW() - 7 dni` (zegar bazy). Strefa czasowa w `since` jest pomijana (jak w `sync`).
- **Wiadomości** (`message`): nieprzeczytane wiadomości do mnie (`read_at IS NULL`), jedna pozycja na rozmowę (ogłoszenie + nadawca) z liczbą `count`. Niezależne od `since`: znikają dopiero po otwarciu rozmowy. Czas = najnowsza nieprzeczytana wiadomość.
- **Ceny** (`price`): przedmioty z mojego zapasu (`inventory_items`, także prywatne) i moich aktywnych ogłoszeń (każdego typu). Powiadomienie, gdy wiersz `price_stats` okresu `all` ma medianę, a do przeliczenia (`sold_at <= computed_at`) weszła sprzedaż z `sold_at > since`. Czas = najnowsza taka sprzedaż.
  - `price_stats` nie trzyma historii (wiersz jest nadpisywany, `computed_at` zmienia się przy każdym przeliczeniu, także bez zmiany ceny), więc powiadomienie mówi o nowej medianie bez kierunku zmiany. Warunek sprzedaży po `since` odsiewa codzienne przeliczenia bez nowych danych.
  - Mediana pojawia się dopiero po przeliczeniu (do `PRICE_RECOMPUTE_INTERVAL_HOURS`), a czas powiadomienia to czas sprzedaży, więc może być wcześniejszy niż moment, w którym powiadomienie się pojawiło.
- **Nowe oferty** (`listing`): aktywne ogłoszenia `give`/`sell`/`trade` innych osób utworzone po `since` z tym samym `component_id` albo `device_id` co moje aktywne `seek` (bez dopasowania komponentu w urządzeniu).
- Kolejność: `created_at` malejąco. Stronicowanie `limit`/`offset` po złożeniu wszystkich trzech list.

## Katalog i edycja jak na wiki (`modules/catalog`)

- Każdy zalogowany nickiem użytkownik może poprawiać każdy komponent i urządzenie oraz zmieniać zawartość urządzenia, nazwy handlowe i EAN. Autor (`created_by`) się nie zmienia.
- Instrukcje, posty, ogłoszenia, pozycje zapasu, usterki i zdjęcia zmienia tylko autor/właściciel.
- Para `(manufacturer, model)` urządzenia jest unikalna, także względem miękko usuniętych.
- Dokumentacja: najpierw `manufacturer_doc_url`, `alldatasheet_url` tylko jako zapas (kolejność w `docs`).
- Odczyty pomijają wiersze z `deleted_at`.

## Zapas, instrukcje, „co mogę zrobić” (`modules/inventory`, `modules/instructions`)

- Pozycja zapasu to komponent albo urządzenie (CHECK w bazie). Urządzenie w zapasie liczy się jako zestaw jego komponentów: ilość = `inventory_items.quantity × device_components.quantity` (`inventory/stock.py`).
- Komponent liczy się jako posiadany, gdy zapas pokrywa całą wymaganą ilość.
- `/inventory/buildable`: instrukcje z co najmniej jednym posiadanym komponentem, sortowane po udziale posiadanych.
- `/instructions/{id}/missing`: braki oraz kto może je mieć (publiczny zapas innych osób, aktywne ogłoszenia `give`/`sell`/`trade` innych osób z komponentem lub urządzeniem, które go zawiera).
- Prywatne pozycje (`is_public = false`) widzi tylko właściciel.

## Użytkownik `system`

- Autor danych startowych. Ukryty w `GET /users`, w `GET /leaderboard`, a `GET /users/system` i `GET /users/system/inventory` zwracają 404.
- Nie jest ukryty w innych miejscach (`created_by` w katalogu, `X-User: system` działa).

## Zdjęcia (`modules/images`)

- Upload czytany porcjami; powyżej `IMAGE_MAX_UPLOAD_MB` (25 MB) → 413 bez czytania reszty.
- Akceptowane formaty wejściowe: JPEG, PNG, WEBP (inne → 415). Przetwarzanie w wątku (`prepare_image_bytes` z `identification/image_utils.py`): orientacja z EXIF nanoszona na piksele, EXIF usuwany (m.in. lokalizacja), dłuższy bok do `IMAGE_MAX_PX` (1280), przezroczystość na białe tło.
- Zapis zawsze jako JPEG. Jakość obniżana (85, 75, 65, 50, 35), aż plik zmieści się w `IMAGE_MAX_STORED_MB` (6 MB); jeśli się nie uda → 413.
- Dane w kolumnie `images.data` (MEDIUMBLOB). `max_allowed_packet` MariaDB ustawiony w `docker-compose.yml` na 64M.
- Użytkownik nie podaje autora ani licencji. `author`, `license`, `source_url` wypełniają tylko dane startowe (zdjęcia z Wikimedia Commons); aplikacja ma pokazywać atrybucję.
- Zdjęcie profilowe: `item_type = user`, `item_id` = id użytkownika, wgrywa je tylko właściciel konta. Aktualne jest najnowsze; jego adres trafia jako `avatar_url` do `/api/users`, `/api/users/me`, `/api/users/{username}` i `/api/leaderboard`.
- Usuwanie miękkie i tylko przez osobę, która wgrała zdjęcie. Plik o danym `id` się nie zmienia, stąd długi cache i `ETag`.

## Paczki do pracy lokalnej (`modules/sync`)

- `/sync/catalog`: `components`, `devices`, `device_trade_names`, `device_eans`, `device_components`; opcjonalnie (`images=true`) zdjęcia komponentów i urządzeń jako base64.
- `/sync/instructions`: `instructions`, `instruction_components`.
- Bez `since`: cały aktualny stan bez usuniętych. Z `since`: wiersze z `updated_at >= since`, razem z miękko usuniętymi (`deleted_at` ustawione). Porównanie `>=`, bo `DATETIME` ma sekundy; klient może dostać wiersz drugi raz i go nadpisuje.
- `cursor` w odpowiedzi to `NOW()` serwera bazy pobrane przed odczytem; klient podaje go jako następne `since`. Strefa czasowa w `since` jest pomijana.
- Do paczek nie trafiają: ogłoszenia, zapas, forum, wiadomości, zdjęcia instrukcji i ogłoszeń.
- Dlatego zmiany w tabelach paczek muszą być miękkie (`deleted_at = NOW()`) i odświeżać `updated_at` (np. zmiana listy komponentów instrukcji ustawia `instruction.updated_at`).
