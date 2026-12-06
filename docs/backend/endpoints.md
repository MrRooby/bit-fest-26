# Endpointy

Wszystko pod `/api` (poza `/health`). Swagger z aktualnymi schematami: `/docs`.

Oznaczenia w kolumnie „X-User”: **wymagany** (brak → 401, nieznany nick → 404), **—** (nagłówek ignorowany).
Listy oznaczone „Page” przyjmują `limit`/`offset` i zwracają `{items, total, limit, offset}` (patrz `architecture.md`).
Każdy endpoint z ciałem lub parametrami może zwrócić 422 przy błędnej walidacji; poniżej wymieniono tylko 422 z reguł biznesowych.

## Serwer

| Metoda | Ścieżka | X-User | Odpowiedź |
|---|---|---|---|
| GET | `/api/server` | — | `{name, version}` (`SERVER_NAME`, `API_VERSION` z `main.py`) |
| GET | `/health` | — | `{"status": "ok"}` |

## users (`modules/users`)

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|---|
| GET | `/api/users` | — | Page | Page[`{username, points, level, avatar_url}`], po nicku, bez `system` | |
| POST | `/api/users` | — | `{username, email}` | 201, `{id, username, email, points, level, created_at, avatar_url}` | 409 nick lub e-mail zajęty |
| GET | `/api/users/me` | wymagany | | jak wyżej (z e-mailem) | |
| GET | `/api/users/me/points` | wymagany | Page | Page[`{id, action, ref_id, points, created_at}`], najnowsze pierwsze | |
| GET | `/api/users/{username}` | — | | `{username, points, level, created_at, avatar_url, listings: [aktywne ogłoszenia z trust_rank]}` | 404 (także dla `system`) |
| GET | `/api/leaderboard` | — | Page | Page[`{position, username, points, level, avatar_url}`], malejąco po punktach, bez `system` | |

Walidacja nicka: `^[A-Za-z0-9_.\-]{3,50}$`, nick `me` zarezerwowany. E-mail: prosty wzorzec `x@y.z`.

## catalog (`modules/catalog`)

Odczyt bez nagłówka, zapis z nagłówkiem. Każdy może edytować każdy wpis.

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|---|
| GET | `/api/components` | — | Page, `q` (w `part_number` i `name`), `category` (dokładna), `trust_rank` (minimalna ranga) | Page[ComponentOut] po `id` | |
| GET | `/api/components/categories` | — | | `["audio", "czujnik", ...]`: kategorie komponentów (bez usuniętych i pustych), w kolejności alfabetycznej bazy | |
| GET | `/api/components/{id}` | — | | ComponentDetail: pola + `docs`, `devices` (z `quantity`), `prices` | 404 |
| POST | `/api/components` | wymagany | `{part_number, name, manufacturer?, category?, description?, manufacturer_doc_url?, alldatasheet_url?}` | 201, ComponentDetail | |
| PATCH | `/api/components/{id}` | wymagany | te same pola, wszystkie opcjonalne (`part_number`, `name` nie mogą być `null`) | ComponentDetail | 404 |
| GET | `/api/devices` | — | Page, `q` (producent, model, „producent model”, nazwa handlowa, dokładny EAN) | Page[DeviceOut] po `id` | |
| GET | `/api/devices/{id}` | — | | DeviceDetail: pola + `docs`, `trade_names`, `eans`, `components` (z `quantity`), `prices` | 404 |
| POST | `/api/devices` | wymagany | `{manufacturer, model, category?, description?, manufacturer_doc_url?}` | 201, DeviceDetail | 409 para producent+model istnieje (także miękko usunięta) |
| PATCH | `/api/devices/{id}` | wymagany | pola opcjonalne | DeviceDetail | 404, 409 |
| POST | `/api/devices/{id}/components` | wymagany | `{component_id, quantity=1}` | 201, DeviceDetail | 404, 409 już jest |
| DELETE | `/api/devices/{id}/components?component_id=` | wymagany | | DeviceDetail | 404 |
| POST | `/api/devices/{id}/trade-names` | wymagany | `{trade_name}` | 201, DeviceDetail | 404, 409 |
| DELETE | `/api/devices/{id}/trade-names?trade_name=` | wymagany | | DeviceDetail | 404 |
| POST | `/api/devices/{id}/eans` | wymagany | `{ean}` (13 cyfr) | 201, DeviceDetail | 404, 409 |
| DELETE | `/api/devices/{id}/eans?ean=` | wymagany | | DeviceDetail | 404 |

- ComponentOut/DeviceOut zawierają `trust_points` i wyliczone `trust_rank`.
- `docs`: lista `{source: "manufacturer"|"alldatasheet", url}`, najpierw producent.
- `prices`: lista `{period (week|month|all), median_price, sales_count, computed_at}` z `price_stats`, pusta, gdy jeszcze nie przeliczono.
- Linki do dokumentacji: tylko `http(s)://`, pusty napis = `null`.
- Usunięcie powiązań jest miękkie; ponowne dodanie przywraca wiersz.
- Brak endpointów usuwania komponentu i urządzenia.

## instructions (`modules/instructions`)

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|---|
| GET | `/api/instructions` | — | Page, `q` (w tytule), `component_id` | Page[`{id, title, author{id,username}, component_count, created_at, updated_at}`], najnowsze pierwsze | |
| GET | `/api/instructions/{id}` | — | | `{id, title, content (Markdown), author, components[{component_id, part_number, name, quantity}], images[{id, mime_type, author, license, source_url}], created_at, updated_at}` | 404 |
| POST | `/api/instructions` | wymagany | `{title, content, components: [{component_id, quantity=1}]}` | 201, jak wyżej | 404 nieznany komponent, 422 duplikat komponentu |
| PATCH | `/api/instructions/{id}` | wymagany | `{title?, content?, components?}`; `components` zastępuje całą listę | jak wyżej | 403 nie autor, 404 |
| DELETE | `/api/instructions/{id}` | wymagany | | 204 (miękko, razem z wymaganiami) | 403, 404 |
| GET | `/api/instructions/{id}/missing` | wymagany | | `{instruction_id, title, required_count, owned_count, missing: [{component_id, part_number, name, required, owned, missing, holders[], listings[]}]}` | 404 |

`holders`: inne osoby z publicznym zapasem (`{username, quantity, device}`; `device` ≠ null, gdy komponent jest w ich urządzeniu). `listings`: aktywne, niesprzedane `give`/`sell`/`trade` innych osób z tym komponentem albo z urządzeniem, które go zawiera.

## inventory (`modules/inventory`)

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|---|
| GET | `/api/inventory` | wymagany | Page | Page[InventoryItemOut] (także prywatne) | |
| POST | `/api/inventory` | wymagany | `{component_id?, device_id?, quantity=1, is_public=true}` (dokładnie jedno id) | 201, InventoryItemOut | 404, 422 oba lub żadne id |
| GET | `/api/inventory/buildable` | wymagany | Page | Page[`{instruction_id, title, required_count, owned_count, percent}`] | |
| PATCH | `/api/inventory/{id}` | wymagany | `{quantity?, is_public?}` | InventoryItemOut | 403, 404 |
| DELETE | `/api/inventory/{id}` | wymagany | | 204 (twarde usunięcie, usterki kaskadowo) | 403, 404 |
| POST | `/api/inventory/{id}/faults` | wymagany | `{description, component_id?}` | 201, FaultOut | 403, 404 |
| DELETE | `/api/faults/{id}` | wymagany | | 204; usterka z zapasu albo z ogłoszenia | 403 nie właściciel egzemplarza, 404 |
| GET | `/api/users/{username}/inventory` | — | Page | Page[InventoryItemOut], tylko `is_public` | 404 |

InventoryItemOut: `{id, component{id, part_number, name}|null, device{id, manufacturer, model}|null, quantity, is_public, faults[], created_at, updated_at}`.
`/buildable`: tylko instrukcje z co najmniej jednym posiadanym komponentem, malejąco po `owned/required`.

## listings (`modules/listings`)

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|---|
| GET | `/api/listings` | — | Page, `type`, `component_id`, `device_id`, `active` (bez = wszystkie), `trust_rank` (minimalna) | Page[ListingOut], najnowsze pierwsze | |
| GET | `/api/listings/map` | — | Page, `min_lat`, `max_lat`, `min_lng`, `max_lng` (wymagane) | Page[ListingOut], tylko aktywne z lokalizacją | 422 min > max |
| GET | `/api/listings/nearby` | — | `lat`, `lng` (wymagane), `radius_km` (0–1000, domyślnie 50), `component_id`, `device_id`, `limit` (0–50, domyślnie 5) | `{radius_km, total, counts{give, sell, trade, seek}, nearest[ListingOut + distance_km]}`, tylko aktywne, od najbliższych | 422 |
| GET | `/api/listings/{id}` | — | | ListingDetail | 404 |
| POST | `/api/listings` | wymagany | `{type, title, description?, component_id?, device_id?, price?, latitude?, longitude?}` | 201, ListingDetail | 404 brak przedmiotu, 422 reguły |
| PATCH | `/api/listings/{id}` | wymagany | te same pola opcjonalne; reguły sprawdzane na stanie po zmianie | ListingDetail | 403, 404, 409 sprzedane, 422 |
| DELETE | `/api/listings/{id}` | wymagany | | 204, `is_active = false` (wiersz zostaje) | 403, 404 |
| POST | `/api/listings/{id}/sold` | wymagany | `{buyer_username, sold_price?}` | ListingDetail | 403, 404 (ogłoszenie, kupujący), 409 już sprzedane, 422 (patrz niżej) |
| POST | `/api/listings/{id}/faults` | wymagany | `{description, component_id?}` | 201, `{id, listing_id, component_id, description, created_at}` | 403, 404 |

- `type`: `give` | `seek` | `sell` | `trade`.
- ListingOut: `{id, type, title, description, component_id, device_id, price, latitude, longitude, is_active, trust_points, trust_rank, sold_price, sold_at, buyer_username, seller{username, level}, created_at, updated_at}`. Liczby dziesiętne jako `float`.
- ListingDetail dodaje: `item{item_type, id, name}|null`, `medians{week, month, all}|null`, `faults[]`, `images[]`.
- Usterkę ogłoszenia usuwa się przez `DELETE /api/faults/{id}` (moduł inventory).
- 422 w `/sold`: `sell` bez `sold_price`; `give` z ceną inną niż 0; typ `seek`/`trade`; kupujący = sprzedający.

## messages (`modules/messages`)

Czat przy ogłoszeniu. Wszystkie endpointy wymagają `X-User`.

| Metoda | Ścieżka | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|
| GET | `/api/messages` | Page | Page[`{listing_id, listing_title, listing_is_active, with_username, last_message, unread}`], ostatnio aktywne pierwsze | |
| GET | `/api/messages/unread` | | `{unread}` (wszystkie nieprzeczytane do mnie) | |
| GET | `/api/listings/{id}/messages?with=<nick>` | Page, `with` (wymagany dla wystawiającego) | Page[MessageOut] od najstarszej; oznacza wiadomości do mnie jako przeczytane | 403 zainteresowany podał `with` inne niż wystawiający, 404, 422 wystawiający bez `with` lub `with` = on sam |
| POST | `/api/listings/{id}/messages` | `{body (1–5000 znaków), to?}` | 201, MessageOut | 403 wystawiający pisze pierwszy, 404, 409 nowa rozmowa przy zamkniętym ogłoszeniu, 422 |

MessageOut: `{id, listing_id, sender, recipient, body, read_at, created_at}` (nicki zamiast id). Reguły: `domain-rules.md`.

## forum (`modules/forum`)

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|---|
| GET | `/api/forum/threads` | — | Page | Page[`{id, title, author, reply_count, created_at, last_post_at}`], ostatnio aktywne pierwsze | |
| POST | `/api/forum/threads` | wymagany | `{title, content}` | 201, ThreadDetail | |
| GET | `/api/forum/threads/{id}` | — | | `{id, title, author, created_at, posts[]}` | 404 |
| POST | `/api/forum/threads/{id}/posts` | wymagany | `{content}` (≤10000 znaków) | 201, PostOut | 404 |
| PATCH | `/api/forum/posts/{id}` | wymagany | `{content}` | PostOut | 403, 404 |
| DELETE | `/api/forum/posts/{id}` | wymagany | | 204; ostatni post usuwa też wątek | 403, 404 |

PostOut: `{id, thread_id, author, author_level, content, created_at, updated_at}`. `reply_count` = posty − 1.

## votes (`modules/votes`)

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|---|
| POST | `/api/votes` | wymagany | `{item_type: component|device|listing, item_id}` | 201, `{item_type, item_id, weight, voted: true, trust_points, trust_rank}` | 403 własna treść, 404, 409 już głosował |
| DELETE | `/api/votes` | wymagany | to samo ciało (JSON w DELETE) | 200, `voted: false`, `weight` = odjęta waga | 404 brak treści lub głosu |

## prices (`modules/prices`)

| Metoda | Ścieżka | X-User | Odpowiedź | Błędy |
|---|---|---|---|---|
| GET | `/api/prices/{item_type}/{item_id}` | — | `{item_type, item_id, medians{week, month, all}, supply{inventory_users, listings}, demand{listings}}` | 404, 422 zły `item_type` |
| GET | `/api/prices/{item_type}/{item_id}/history` | — (`?days=1..3650`) | `{item_type, item_id, sales[{sold_at, price, listing_type}]}` od najstarszej; oddane za darmo z ceną 0 | 404, 422 |

`item_type`: `component` | `device`. Każdy okres: `{median_price, sales_count, computed_at}` albo `null`, gdy zadanie jeszcze nie przeliczyło.

## images (`modules/images`)

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź | Błędy |
|---|---|---|---|---|---|
| POST | `/api/images` | wymagany | multipart: `file`, `item_type` (`component`/`device`/`listing`/`instruction`/`user`), `item_id` | 201, ImageMeta | 403 `user` nie na własne konto, 404 brak rekordu, 413 za duże, 415 nie obraz |
| GET | `/api/images?item_type=&item_id=` | — | Page | Page[ImageMeta] od najstarszego | |
| GET | `/api/images/{id}` | — | nagłówek `If-None-Match` opcjonalnie | plik (`image/jpeg`), `Cache-Control: public, max-age=86400`, `ETag` | 304, 404 |
| DELETE | `/api/images/{id}` | wymagany | | 204 (miękko) | 403 nie autor uploadu, 404 |

ImageMeta: `{id, item_type, item_id, mime_type, size_bytes, author, license, source_url, uploaded_by (nick), created_at, url}`. Upload nie przyjmuje autora ani licencji.

## notifications (`modules/notifications`)

Liczone na bieżąco z istniejących tabel, bez własnej tabeli. Reguły: `domain-rules.md`.

| Metoda | Ścieżka | X-User | Wejście | Odpowiedź |
|---|---|---|---|---|
| GET | `/api/notifications` | wymagany | Page, `since?` (datetime, domyślnie 7 dni wstecz wg zegara bazy) | `{items: [NotificationOut], total, limit, offset, since, now}`, najnowsze pierwsze |

NotificationOut: `{id, type: message|price|listing, title, body, created_at, listing_id, with_username, item_type, item_id, count}`.

- `id`: stały klucz (`message:<listing_id>:<nadawca>`, `price:<item_type>:<item_id>`, `listing:<listing_id>`).
- `message`: cel `listing_id`, `with_username` = nick nadawcy tylko, gdy jestem wystawiającym (do `?with=`); `count` = liczba nieprzeczytanych.
- `price`: cel `item_type` + `item_id`.
- `listing`: cel `listing_id`, dodatkowo `item_type` + `item_id` przedmiotu.
- `now`: czas bazy w chwili zapytania (aplikacja może go zapamiętać jako „obejrzane do”).

## sync (`modules/sync`)

| Metoda | Ścieżka | X-User | Parametry | Odpowiedź |
|---|---|---|---|---|
| GET | `/api/sync/catalog` | — | `since?` (datetime), `images=false` | `{since, cursor, components[], devices[], device_trade_names[], device_eans[], device_components[], images[]|null}` |
| GET | `/api/sync/instructions` | — | `since?` | `{since, cursor, instructions[], instruction_components[]}` |

Wiersze zawierają `updated_at` i `deleted_at`. Następne wywołanie: `?since=<cursor>`. Zdjęcia jako `data_base64` (`null` dla usuniętych). Szczegóły: `domain-rules.md`.

## identification (`modules/identification`, moduł AI)

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/api/identification/status` | czy moduł włączony i jego limity |
| POST | `/api/identification/identify` | multipart `file`, `scan_type` (`pcb`/`device`); błędy `{error, message}`: 413, 415, 422, 502, 503, 504 |

Pełny kontrakt: `docs/vlm/api_contract.md`. Moduł nie zapisuje nic do bazy.

## assistant

Moduł AI z własnym formatem błędów `{error, message}`; kontrakt i kody błędów: `docs/llm/api_contract.md`.

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/api/assistant/status` | czy asystent włączony i jego limity (`max_question_chars`) |
| POST | `/api/assistant/ask` | `{question, component_id?, device_id?, include_inventory?, history?}`; `X-User` wymagany tylko przy `include_inventory` (401 bez niego); odpowiedź z `sources` i `warnings` |
