# Backend FastAPI — dokumentacja dla agentów AI

Krótki przewodnik po `backend/` dla agentów, które mają w nim pracować. Opisuje stan kodu, a nie plany. Gdy coś tu nie zgadza się z kodem, kod jest źródłem prawdy (popraw ten plik).

## Orientacja w 2 minuty

1. Przeczytaj `CLAUDE.md` (zasady zespołu: zakres z `PLAN.md`, własny branch, jeden commit na zmianę, bez dopisków o AI).
2. Wejście aplikacji: `backend/app/main.py` (`create_app`, `MODULE_ROUTERS`, `lifespan`).
3. Rdzeń wspólny: `backend/app/core/` (ustawienia, sesja bazy, `X-User`, modele ORM, punkty, rangi zaufania, stronicowanie).
4. Funkcje: `backend/app/modules/<moduł>/{router,schemas,service}.py`. Router jest cienki, logika i błędy HTTP są w `service.py`.
5. Schemat bazy: `db/schema.sql` (jedyne źródło tabel, bez migracji), opis w `DB.md`. Modele ORM w `backend/app/core/models.py` muszą się z nim zgadzać.
6. Plan i decyzje API: `API.md`. Różnice między `API.md` a kodem: patrz [architecture.md](architecture.md#rozbieżności-z-apimd).

## Pliki

| Plik | Co zawiera |
|---|---|
| [architecture.md](architecture.md) | układ katalogów, baza i sesje, `X-User`, ustawienia, `lifespan`, stronicowanie, błędy, uruchomienie |
| [endpoints.md](endpoints.md) | wszystkie endpointy według modułów: metoda, ścieżka, nagłówek, parametry, odpowiedź, kody błędów |
| [domain-rules.md](domain-rules.md) | reguły domenowe: punkty, poziomy, zaufanie, wycena, ogłoszenia, czat, zdjęcia, paczki, edycja jak na wiki |
| [testing.md](testing.md) | uruchamianie testów na prawdziwej MariaDB, fixtures, pułapki |
| [adding-a-module.md](adding-a-module.md) | lista kroków przy dodawaniu modułu lub tabeli, zasady gita |

## Moduły

| Moduł | Katalog | Prefiks / główne ścieżki |
|---|---|---|
| users | `modules/users` | `/api/users`, `/api/leaderboard` |
| catalog | `modules/catalog` | `/api/components`, `/api/devices` |
| instructions | `modules/instructions` | `/api/instructions` |
| inventory | `modules/inventory` | `/api/inventory`, `/api/faults/{id}`, `/api/users/{username}/inventory` |
| listings | `modules/listings` | `/api/listings` |
| messages | `modules/messages` | `/api/messages`, `/api/listings/{id}/messages` |
| forum | `modules/forum` | `/api/forum` |
| votes | `modules/votes` | `/api/votes` |
| prices | `modules/prices` | `/api/prices`, zadanie w tle `jobs.py` |
| images | `modules/images` | `/api/images` |
| sync | `modules/sync` | `/api/sync` |
| notifications | `modules/notifications` | `/api/notifications` |
| identification | `modules/identification` | `/api/identification` (moduł AI Kamila, opis w `docs/vlm/`) |
| assistant | `modules/assistant` | brak `router.py`, endpointy nie są podpięte (opis planu w `docs/llm/`) |

Dodatkowo w `main.py`: `GET /api/server` (nazwa i wersja serwera) i `GET /health`.

## Szybki start

```bash
cd backend
uv sync
DATABASE_URL=mysql://<user>:<hasło>@127.0.0.1:3306/elektro uv run uvicorn app.main:app --reload
# Swagger: http://127.0.0.1:8000/docs
curl -H 'X-User: mrrooby' http://127.0.0.1:8000/api/users/me
```

Testy: [testing.md](testing.md).
