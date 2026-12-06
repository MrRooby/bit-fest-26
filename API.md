# Backend FastAPI

Plan głównego backendu Elektroświadomości. Opiera się na `PLAN.md` (funkcje) i `DB.md` (schemat bazy).
Moduł identyfikacji AI (VLM) jest opisany osobno w `ai_docks/` na branchu `kamil_ai`; ten plan obejmuje całą resztę i wspólny rdzeń, z którego korzysta też moduł AI.

Miejsca oznaczone **[do decyzji]** wymagają ustalenia w zespole przed implementacją.

## Rola backendu

- Jedyny punkt dostępu aplikacji mobilnej do danych: telefon nie łączy się z MariaDB ani z VLM bezpośrednio.
- Każdy community serwer uruchamia ten sam backend; aplikacja łączy się z adresem wybranego serwera.
- Działa także bez modułu AI (moduł jest opcjonalny i wyłączany w `.env`).

## Stack

| Warstwa | Wybór | Uwagi |
|---|---|---|
| Framework | FastAPI, Python 3.12+ | jak w `backend/pyproject.toml` Kamila |
| Zarządzanie projektem | `uv` | jak u Kamila |
| Konfiguracja | `pydantic-settings`, plik `.env` | jak u Kamila |
| Dostęp do bazy | SQLAlchemy 2.0 async + sterownik `asyncmy` | wspólne z modułem AI Kamila (`models.py`); złożone zapytania (mediany, „co mogę zrobić”) jako zwykły SQL przez SQLAlchemy |
| Tabele | z `db/schema.sql`, bez migracji | ORM tylko mapuje istniejące tabele, nie tworzy ich |
| Użytkownik | nagłówek `X-User` z nickiem, bez logowania | na czas rozwoju; logowanie później (patrz niżej) |
| Zadania w tle | pętla `asyncio` uruchamiana w `lifespan` | bez Celery/Redis, tak jak w module AI |
| Testy | `pytest`, `pytest-asyncio`, `httpx` | jak u Kamila |

## Struktura katalogów

Ta sama konwencja co moduł identyfikacji: każdy moduł ma `router.py`, `schemas.py`, `service.py`, `repository.py`, `models.py`.

```text
backend/
├── app/
│   ├── main.py              # tworzenie aplikacji, rejestracja routerów, lifespan
│   ├── core/
│   │   ├── config.py        # ustawienia ogólne (DB, limity)
│   │   ├── db.py            # silnik i sesja SQLAlchemy
│   │   ├── deps.py          # get_db, get_current_user (z nagłówka X-User)
│   │   └── pagination.py    # wspólne stronicowanie
│   └── modules/
│       ├── users/           # lista użytkowników, profile
│       ├── catalog/         # komponenty, urządzenia, nazwy handlowe, EAN, zawartość urządzeń
│       ├── instructions/    # instrukcje i wymagane komponenty
│       ├── inventory/       # własny zapas, usterki egzemplarzy
│       ├── listings/        # ogłoszenia (market + mapa), sprzedaż
│       ├── forum/           # wątki i posty
│       ├── votes/           # weryfikacja treści przez społeczność
│       ├── points/          # punkty i poziomy (używane przez inne moduły)
│       ├── prices/          # mediany cen, zadanie przeliczające
│       ├── images/          # upload i serwowanie zdjęć
│       ├── sync/            # paczki do pracy lokalnej
│       └── identification/  # moduł AI (Kamil)
└── tests/
```

## Moduły i endpointy

Wszystkie endpointy pod prefiksem `/api`.

## Użytkownik bez logowania (na czas rozwoju)

- Nie ma logowania ani haseł. Aplikacja wysyła nick bieżącego użytkownika w nagłówku `X-User` (np. `X-User: mrrooby`).
- `get_current_user` w `core/deps.py` szuka użytkownika po nicku; brak nagłówka przy zapisie → `401`, nieznany nick → `404`.
- Odczyt działa bez nagłówka.
- Później `get_current_user` zostanie podmienione na prawdziwe logowanie; endpointy i moduł AI Kamila się nie zmienią, bo korzystają tylko z tej zależności.
- Bez logowania każdy może podszyć się pod dowolny nick, więc serwer z tą wersją nie powinien być publicznie dostępny.

### `users` — użytkownicy

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/users` | lista użytkowników (do wyboru nicka w aplikacji) |
| POST | `/users` | utworzenie użytkownika (nick, e-mail) |
| GET | `/users/me` | profil użytkownika z nagłówka `X-User`: punkty, poziom |
| GET | `/users/{username}` | publiczny profil: punkty, poziom, publiczne ogłoszenia |

Poziom wyliczany z `users.points` według progów w konfiguracji backendu (nie w bazie): co 100 punktów kolejny poziom.

Konto `system` (autor danych startowych) jest ukryte: nie ma go w `/users`, w rankingu, a `/users/system` i `/users/system/inventory` zwracają 404.

### `catalog` — komponenty i urządzenia

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/components` | lista z wyszukiwaniem (`q` po `part_number`/`name`), filtrem `category`, `trust_rank` |
| GET | `/components/categories` | lista kategorii komponentów do filtra w katalogu |
| GET | `/components/{id}` | szczegóły + linki do dokumentacji + urządzenia, w których występuje + mediana cen |
| POST | `/components` | dodanie komponentu przez użytkownika (punkty `component_added`) |
| PATCH | `/components/{id}` | poprawka wpisu |
| GET | `/devices` | lista z wyszukiwaniem po producencie, modelu, nazwie handlowej, EAN |
| GET | `/devices/{id}` | szczegóły + nazwy handlowe + EAN + komponenty w środku + zdjęcia + mediana cen |
| POST | `/devices` | dodanie urządzenia (punkty `device_added`) |
| PATCH | `/devices/{id}` | poprawka wpisu |
| POST/DELETE | `/devices/{id}/components` | dodanie / usunięcie komponentu z zawartości urządzenia |
| POST/DELETE | `/devices/{id}/trade-names`, `/devices/{id}/eans` | nazwy handlowe i kody EAN |

- Dokumentacja: w odpowiedzi najpierw `manufacturer_doc_url`, `alldatasheet_url` tylko jako zapas (zgodnie z `PLAN.md`).
- Dodanie linku do dokumentacji daje punkty `doc_added`.
- Usuwanie jest miękkie (`deleted_at`), żeby paczki do pracy lokalnej widziały usunięcia.
- Każdy użytkownik może edytować każdy wpis w katalogu, jak na wiki.

### `instructions` — instrukcje do craftowania

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/instructions` | lista, filtr po komponencie |
| GET | `/instructions/{id}` | treść (Markdown) + wymagane komponenty + zdjęcia |
| POST | `/instructions` | dodanie (punkty `instruction_added`) |
| PATCH / DELETE | `/instructions/{id}` | edycja / miękkie usunięcie przez autora |
| GET | `/instructions/{id}/missing` | czego bieżącemu użytkownikowi brakuje do tej instrukcji i kto może to mieć |

`/missing` liczy braki z `instruction_components` minus zapas użytkownika (komponenty luzem + komponenty z urządzeń przez `device_components`). Dla każdego braku zwraca osoby z publicznym zapasem (`is_public = TRUE`) i aktywne ogłoszenia `give` / `sell` / `trade`.

### `inventory` — własny zapas i usterki

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/inventory` | mój zapas |
| POST / PATCH / DELETE | `/inventory`, `/inventory/{id}` | dodanie / zmiana ilości i widoczności / usunięcie |
| GET | `/inventory/buildable` | instrukcje, które mogę wykonać z zapasu, posortowane po procencie posiadanych komponentów |
| GET | `/users/{username}/inventory` | publiczny zapas innej osoby |
| POST / DELETE | `/inventory/{id}/faults`, `/faults/{id}` | usterki mojego egzemplarza |

### `listings` — market i mapa (jedna tabela)

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/listings` | lista z filtrami: `type`, `component_id`, `device_id`, `active`, `trust_rank` |
| GET | `/listings/map` | ogłoszenia z lokalizacją w obszarze mapy (`min_lat`, `max_lat`, `min_lng`, `max_lng`) |
| GET | `/listings/nearby` | aktywne ogłoszenia w promieniu od punktu (`lat`, `lng`, `radius_km`, opcjonalnie `component_id` / `device_id`): liczby według typu i najbliższe z odległością |
| GET | `/listings/{id}` | szczegóły + usterki + zdjęcia + mediana cen przedmiotu |
| POST | `/listings` | dodanie (punkty `listing_added`) |
| PATCH / DELETE | `/listings/{id}` | edycja / zamknięcie przez autora |
| POST | `/listings/{id}/sold` | zamknięcie transakcji: `sell` ze `sold_price`, `give` z ceną 0 (oddane za darmo zaniża medianę); `buyer_username`; punkty `item_sold` dla wystawiającego i `item_bought` dla odbierającego |
| POST / DELETE | `/listings/{id}/faults`, `/faults/{id}` | usterki wystawionego egzemplarza |

Ogłoszenia są zwracane niezależnie od rangi zaufania; aplikacja pokazuje rangę przy każdym.

### `forum`

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/forum/threads` | lista wątków |
| POST | `/forum/threads` | nowy wątek z pierwszym postem |
| GET | `/forum/threads/{id}` | wątek z postami |
| POST | `/forum/threads/{id}/posts` | odpowiedź (punkty `forum_post_added`) |
| PATCH / DELETE | `/forum/posts/{id}` | edycja / usunięcie własnego posta |

### `votes` — punkty zaufania

| Metoda | Endpoint | Opis |
|---|---|---|
| POST | `/votes` | głos na `component` / `device` / `listing` (`item_type`, `item_id`) |
| DELETE | `/votes` | cofnięcie głosu |

- Jeden głos na użytkownika (`UNIQUE` w `content_votes`); nie można głosować na własną treść.
- Waga głosu = poziom głosującego, ale najwyżej limit (cap), żeby nikt nie miał przewagi nad resztą — aplikacja działa w duchu socjalistycznym.
- Waga zapisywana w `content_votes.weight`; głos dodaje ją do `trust_points` treści, cofnięcie głosu odejmuje.
- Nie ma jednego progu weryfikacji. Backend wylicza z `trust_points` rangę zaufania treści i zwraca ją w odpowiedzi (`trust_rank`).
- Limit wagi i progi rang w konfiguracji:

| Ranga zaufania | Punkty zaufania |
|---|---|
| Nowe | 0–9 |
| Potwierdzone | 10–49 |
| Zaufane | 50–99 |
| Zweryfikowane | 100+ |

- Limit wagi głosu: 5.

### `points` — punkty i poziomy

Bez własnych endpointów zapisu. Wspólna funkcja `award(user_id, action, ref_id)` wywoływana przez inne moduły w tej samej transakcji: dodaje wiersz do `point_events` i zwiększa `users.points`. Usunięcie treści nie odbiera punktów.

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/users/me/points` | historia moich punktów |
| GET | `/leaderboard` | ranking użytkowników |

Punkty za akcje (w konfiguracji):

| Akcja | Punkty |
|---|---|
| `instruction_added` | 20 |
| `device_added` | 15 |
| `item_sold` | 10 |
| `component_added` | 5 |
| `listing_added` | 5 |
| `item_bought` | 5 |
| `doc_added` | 3 |
| `forum_post_added` | 2 |

### `prices` — wycena

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/prices/{item_type}/{item_id}` | mediany z `price_stats` (tydzień, miesiąc, całość) + podaż i popyt |
| GET | `/prices/{item_type}/{item_id}/history` | historia sprzedaży (data, cena, typ ogłoszenia) od najstarszej; `?days=` zawęża do ostatnich dni |

- Mediany przelicza zadanie w tle (`lifespan`) raz dziennie i zapisuje w `price_stats`; endpoint tylko czyta gotowe wartości.
- Przeliczanie jest rozłożone w czasie: małe porcje komponentów i urządzeń z przerwami między nimi, a nie wszystko naraz, żeby nie obciążać serwera.
- Podaż: publiczne zapasy + aktywne ogłoszenia `give` / `sell` / `trade`. Popyt: aktywne ogłoszenia `seek`.

### `messages` — czat przy ogłoszeniach

Jak na OLX: rozmowa to ogłoszenie i dwie osoby. Bez websocketów, aplikacja odpytuje okresowo.

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/messages` | moje rozmowy: ogłoszenie, rozmówca, ostatnia wiadomość, liczba nieprzeczytanych |
| GET | `/messages/unread` | liczba nieprzeczytanych (znaczek na zakładce) |
| GET | `/listings/{id}/messages?with=<nick>` | wiadomości rozmowy od najstarszej; oznacza moje jako przeczytane; wystawiający podaje `with` |
| POST | `/listings/{id}/messages` | wiadomość: `body`, wystawiający podaje `to` |

- Zainteresowany pisze zawsze do wystawiającego. Wystawiający odpowiada tylko osobom, które już napisały (403).
- Nową rozmowę można zacząć tylko przy aktywnym ogłoszeniu (409); istniejąca trwa po zamknięciu.
- Wiadomości są prywatne i nie trafiają do paczek.

### `notifications` — powiadomienia

Bez nowej tabeli i bez push: liczone na bieżąco z `messages`, `price_stats`, `listings` i `inventory_items`. Aplikacja odpytuje okresowo.

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/notifications?since=<czas>` | moje powiadomienia od najnowszych (`limit`/`offset`), z `since` i `now` w odpowiedzi |

- Nieprzeczytane wiadomości do mnie, jedna pozycja na rozmowę (niezależnie od `since`).
- Nowa mediana ceny przedmiotu z mojego zapasu lub aktywnych ogłoszeń, gdy weszła do niej sprzedaż po `since`. Bez kierunku zmiany, bo `price_stats` nie ma historii.
- Nowe aktywne ogłoszenie `give`/`sell`/`trade` innej osoby z przedmiotem z mojego aktywnego `seek`, utworzone po `since`.
- Bez `since`: ostatnie 7 dni. Każde powiadomienie ma `type`, `title`, `body`, `created_at` i cel nawigacji (`listing_id`, `with_username`, `item_type`, `item_id`).

### `images` — zdjęcia

| Metoda | Endpoint | Opis |
|---|---|---|
| POST | `/images` | upload (`multipart`: plik, `item_type`, `item_id`); `item_type=user` to zdjęcie profilowe, tylko na własne konto |
| GET | `/images/{id}` | plik zdjęcia (z nagłówkami cache) |
| GET | `/images?item_type=&item_id=` | lista zdjęć rekordu z atrybucją (`author`, `license`, `source_url`) |
| DELETE | `/images/{id}` | usunięcie własnego zdjęcia |

- Przed zapisem do bazy: walidacja typu, usunięcie EXIF (lokalizacja!), kompresja. Można użyć `image_utils.py` z modułu Kamila.
- Atrybucja musi być pokazywana w aplikacji dla zdjęć z wolnych licencji.
- Upload może być większy niż limit; backend kompresuje zdjęcie, a do bazy trafia plik najwyżej 6 MB.
- Górna granica uploadu: 25 MB (`IMAGE_MAX_UPLOAD_MB`), większy plik → 413.
- Przy uploadzie użytkownik nie podaje autora ani licencji; `author`, `license`, `source_url` wypełniają tylko dane startowe (zdjęcia z Wikimedia Commons).

### `sync` — paczki do pracy lokalnej

| Metoda | Endpoint | Opis |
|---|---|---|
| GET | `/sync/catalog?since=<znacznik>` | zmiany w `components`, `devices`, `device_trade_names`, `device_eans`, `device_components` od podanego czasu, razem z usuniętymi (`deleted_at`) |
| GET | `/sync/instructions?since=<znacznik>` | to samo dla `instructions`, `instruction_components` |
| GET | `/server` | nazwa i wersja serwera (dla ekranu wyboru serwera w aplikacji) |

- Bez `since` zwraca całość (pierwsze pobranie).
- Odpowiedź zawiera nowy znacznik do następnego wywołania.
- Ogłoszenia nie są w paczkach (zgodnie z ustaleniami).
- Zdjęcia nie wchodzą do paczek domyślnie; użytkownik może je wybrać przy pobieraniu (parametr `images=true`).

### `identification` — moduł AI (Kamil)

Zgodnie z `ai_docks/etap_2_backend_db.md`: `/identification/*`, włączany przez `IDENTIFICATION_ENABLED`. Korzysta ze wspólnych `core/db.py`, `core/deps.py` (`get_current_user`) i `points.award`.

## Wspólne zasady

- Błędy jako JSON `{"detail": "..."}` z właściwym kodem HTTP (400, 401, 403, 404, 409, 422).
- Listy stronicowane: `limit` (domyślnie 50, max 200) i `offset`; odpowiedź z `total`.
- Tylko autor może edytować i usuwać swoje ogłoszenia, posty, zapas i zdjęcia.
- Zapytania do katalogu zawsze z `deleted_at IS NULL`.
- Dokumentacja API generowana automatycznie pod `/docs` (Swagger).

## Zadania w tle (`lifespan`)

| Zadanie | Kiedy |
|---|---|
| Przeliczanie median cen do `price_stats` | raz dziennie, porcjami |
| Czyszczenie modułu AI (pliki tymczasowe, retencja 30 dni) | według planu Kamila |

## Uruchomienie

- Nowa usługa `backend` w `docker-compose.yml` obok `db`, łączy się z bazą po sieci Dockera (`db:3306`).
- Konfiguracja w `.env`: dane do bazy (te same zmienne co MariaDB), ustawienia modułu AI.
- Port bazy przestaje być wystawiany na zewnątrz; na świat wystawiony jest tylko backend.

## Kolejność prac

1. Rdzeń: `core/` (config, db, security, deps), `main.py`, endpoint `/server`, usługa w `docker-compose.yml`.
2. `users` i `get_current_user` z nagłówka `X-User`.
3. `catalog` (odczyt), `sync` — najważniejsze dla pracy lokalnej i dla modułu AI.
4. `inventory`, `instructions` z `/buildable` i `/missing`.
5. `listings` z mapą i sprzedażą, `points`, `votes`.
6. `prices` z zadaniem w tle, `images`, `forum`.
7. Zapis do katalogu (`POST`/`PATCH` komponentów i urządzeń).

## Do decyzji (zbiorczo)

1. Logowanie: odłożone na później (dane startowe mają już hashe bcrypt, gdyby wybrać bcrypt).
