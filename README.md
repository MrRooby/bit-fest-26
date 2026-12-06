# Elektroświadomość

Platforma do drugiego życia elektroniki: katalog komponentów i urządzeń, market elektrośmieci,
własny zapas części, instrukcje „co z tego zrobię”, forum i asystent AI, który rozpoznaje części
na zdjęciach płytek. Klimat: post-apo śmieciarstwo.

Projekt powstał na hackathon **bit-fest 2026**. Zakres i założenia opisuje [PLAN.md](PLAN.md).

## Co potrafi

- **Katalog** komponentów i urządzeń: opisy, dokumentacja producenta, części w środku urządzenia,
  rangi zaufania wpisów (głosy „Potwierdzam”), dodawanie i edycja przez użytkowników.
- **Market**: ogłoszenia *sprzedam / oddam / wymienię / szukam*, mapa ogłoszeń, rozmowy przy
  ogłoszeniu (jak na OLX), oznaczanie jako sprzedane.
- **Wycena z wolnego rynku**: mediany cen sprzedaży (tydzień, miesiąc, całość), podaż i popyt,
  historia sprzedaży; oddania za darmo zaniżają medianę.
- **Własny zapas**: urządzenia i części z ilością, widocznością i usterkami egzemplarza.
- **Crafting**: instrukcje z listą potrzebnych części, postęp „mam / brakuje” liczony z zapasu
  (także z części w urządzeniach) i lista osób, które mają brakujące elementy.
- **Społeczność**: forum, ranking, punkty i poziomy za aktywność, powiadomienia.
- **AI (opcjonalnie)**: rozpoznawanie komponentów na zdjęciu płytki (VLM) i asystent czatu
  „Naczelny Złomiarz” (LLM z wiedzą z bazy).
- **Self-hosting**: własny serwer społeczności stawia się jednym `docker compose`.

## Architektura

```mermaid
flowchart LR
    APP["Aplikacja Expo<br/>telefon (Android) + PC (www)"] <--> API["Backend<br/>FastAPI"]
    API <--> DB[("MariaDB")]
    API <--> VLM["VLM<br/>komponenty na zdjęciach PCB"]
    API <--> LLM["LLM<br/>asystent czatu"]
```

- **Aplikacja** (`mobile/`): jedna baza kodu Expo / React Native. Na telefonie układ mobilny,
  w przeglądarce od 1024 px szerokości osobny układ PC (`mobile/src/desk/`). Rozmawia wyłącznie
  z backendem.
- **Backend** (`backend/`): FastAPI, SQLAlchemy (async), MariaDB. Pośredniczy też w wywołaniach
  modeli AI. Użytkownika wskazuje nagłówek `X-User` (bez logowania w MVP).
- **Baza** (`db/`): schemat w `db/schema.sql` (bez migracji), dane startowe w seedach.

## Struktura repozytorium

| Katalog / plik | Zawartość |
|---|---|
| `backend/` | API FastAPI: moduły w `app/modules/`, rdzeń w `app/core/`, testy w `tests/` |
| `mobile/` | aplikacja Expo: ekrany w `src/app/`, widok PC w `src/desk/`, logika w `src/features/` |
| `db/` | schemat bazy i seedy z danymi startowymi |
| `docs/` | dokumentacja techniczna: `backend/`, `mobile/`, `vlm/`, `llm/`, `importer/` |
| `gui/` | atrapa interfejsu PC w czystym HTML (wzór wyglądu widoku PC) |
| `frontend/` | wcześniejsza wersja webowa (HTML/JS) |
| `duck-model/`, `duck-demo/` | model 3D kaczki i demo jej animacji |
| `scripts/` | skrypty pomocnicze (zdjęcia komponentów, ilustracje) |
| [PLAN.md](PLAN.md) · [API.md](API.md) · [DB.md](DB.md) · [GUI.md](GUI.md) | założenia, API, schemat bazy, ekrany |

## Szybki start

Wymagania: Docker z Compose, Node.js 20+ (aplikacja), opcjonalnie [uv](https://docs.astral.sh/uv/)
do pracy nad backendem bez Dockera.

### 1. Serwer (backend + baza)

```bash
cp .env.example .env          # ustaw własne hasła
docker compose up -d --build  # MariaDB + backend na http://localhost:8000
```

Schemat bazy wgrywa się sam przy pierwszym starcie. Dane startowe wgrywa się ręcznie, w tej kolejności:

```bash
for f in seed.sql seed2.sql seed_users.sql seed_content.sql seed_photos.sql seed_listing_photos.sql; do
  docker compose exec -T db sh -c 'mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"' < "db/$f"
done
```

Pełna baza komponentów z importera (`db/seed_components_import.sql`) nie jest w repozytorium,
generuje się ją według [docs/importer/plan.md](docs/importer/plan.md) i wgrywa po `seed2.sql`.

Sprawdzenie: `curl http://localhost:8000/health` oraz `curl http://localhost:8000/api/server`.

### 2. Aplikacja

```bash
cd mobile
npm install
npx expo start --web          # przeglądarka: http://localhost:8081 (szerokie okno = widok PC)
npx expo run:android          # telefon z Androidem (build deweloperski)
```

Adres serwera ustawia zmienna `EXPO_PUBLIC_SERVER_URL` (np. `EXPO_PUBLIC_SERVER_URL=http://192.168.1.10:8000`).
Użytkownika wybiera się w aplikacji; seedy zakładają konta testowe, np. `mrrooby`, `harry`, `salaan`.

### 3. AI (opcjonalnie)

Moduły AI są domyślnie wyłączone. Włącza się je w `.env`:

| Zmienna | Znaczenie |
|---|---|
| `IDENTIFICATION_ENABLED=true` | rozpoznawanie komponentów na zdjęciach (VLM) |
| `VLM_BASE_URL`, `VLM_MODEL`, `VLM_API_KEY` | dowolne API zgodne z OpenAI, domyślnie lokalna Ollama |
| `ASSISTANT_ENABLED=true` | asystent czatu |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | model asystenta |
| `RAG_ENABLED=true` | wyszukiwanie semantyczne w wiedzy z bazy (embeddingi) |

Lokalny model przez Ollamę: `docker compose --profile ai-local up -d`.
Szczegóły i kontrakty API: [docs/vlm/](docs/vlm/) i [docs/llm/](docs/llm/).

## Praca nad kodem

### Backend

```bash
cd backend
uv sync
DATABASE_URL='mysql://elektro:<hasło>@127.0.0.1:3306/elektro' uv run uvicorn app.main:app --reload
```

Testy działają na prawdziwej MariaDB (każdy plik testów dostaje świeżą bazę ze schematem i seedami):

```bash
TEST_MARIADB_URL='mysql://root:<hasło>@127.0.0.1:3306' uv run pytest
```

Przewodnik po kodzie, endpointach i regułach domenowych: [docs/backend/](docs/backend/README.md).

### Aplikacja

```bash
cd mobile
npm test             # Jest
npm run typecheck    # TypeScript
npm run lint         # ESLint
```

Plan i opis frontendu: [docs/mobile/](docs/mobile/).

### Zasady zespołu

Każda osoba pracuje na własnym branchu, merge robimy ręcznie, jeden commit to jedna logiczna
zmiana, bez force-pusha. Pełne zasady (także dla agentów AI): [CLAUDE.md](CLAUDE.md).

## Dane i licencje

- Baza komponentów pochodzi tylko ze źródeł pozwalających na redystrybucję: Wikidata (CC0)
  i biblioteki KiCad (CC-BY-SA 4.0), dlatego jest udostępniana na **CC-BY-SA 4.0**.
  Każdy rekord ma zapisane źródło (`source`, `source_url`).
- Zdjęcia urządzeń z seedów pochodzą z Wikimedia Commons; autor i licencja są zapisane przy każdym zdjęciu
  i wyświetlane w aplikacji.
- Linki do dokumentacji producentów tylko się otwiera, bez kopiowania plików.
