# Dodawanie modułu lub zmiany w API

Najpierw sprawdź, czy zmiana wynika z `PLAN.md`. Nie dodawaj funkcji spoza planu. Gdy brakuje decyzji, zapytaj człowieka (`CLAUDE.md`).

## Nowy moduł: lista kroków

1. **Katalog** `backend/app/modules/<moduł>/` z plikami `__init__.py` (pusty), `router.py`, `schemas.py`, `service.py`.
2. **Router**: `router = APIRouter(prefix="/api", tags=["<moduł>"])`. Funkcje cienkie: zależności `DbSession`, `CurrentUser` / `OptionalUser`, `Paging`, potem jedno wywołanie `service.*`. `response_model` i `status_code` (201 dla tworzenia, 204 dla usuwania).
3. **Schematy**: Pydantic v2. Osobne modele wejścia (`...Create`, `...Update`) i wyjścia (`...Out`). Listy zwracają `Page[T]` z `app.core.pagination`. Napisy z `StringConstraints(strip_whitespace=True, min_length=1, max_length=...)` zgodnie z długością kolumny.
4. **Serwis**: zapytania SQLAlchemy 2.0 (`select`, `db.scalar`, `db.scalars`, `db.execute`). Błędy jako `HTTPException` z polskim `detail` (403 nie autor, 404 brak, 409 konflikt stanu, 422 reguła biznesowa). Każdy zapis kończy się `await db.commit()`; potem odczytaj świeże dane (`db.refresh`, `populate_existing=True` albo `db.expire_all()`).
5. **Rejestracja**: import routera w `backend/app/main.py` i dopisanie go do krotki `MODULE_ROUTERS`. Uwaga na kolejność ścieżek: stałe ścieżki (np. `/inventory/buildable`) przed parametrycznymi (`/inventory/{id}`) w tym samym routerze.
6. **Tabela (jeśli potrzebna)**:
   - `CREATE TABLE` w `db/schema.sql` (InnoDB, `utf8mb4_unicode_ci`, `id BIGINT UNSIGNED AUTO_INCREMENT`, `created_at`/`updated_at` jak w innych tabelach),
   - model w `backend/app/core/models.py` (typy `ID`, `UINT`, `server_default` dla wartości domyślnych bazy),
   - opis w `DB.md` (sekcja tabeli i diagram),
   - jeśli tabela ma trafiać do paczek: `updated_at` i `deleted_at`, miękkie usuwanie i obsługa w `modules/sync`,
   - na serwerach z danymi potrzebny będzie ręczny `ALTER`/`CREATE` (zgłoś to człowiekowi).
7. **Punkty (jeśli akcja je daje)**: `await award(db, user.id, "<akcja>", ref_id=...)` z `app.core.points` przed `commit()`, w tej samej transakcji. Nowa akcja wymaga: wartości w `ENUM` `point_events.action` (`db/schema.sql`), w `POINT_ACTIONS` (`core/models.py`), w `PointAction` (`core/points.py`), pola `points_<akcja>` w `CoreSettings` i opisu w `API.md`. Nowa akcja punktowana to zmiana zakresu, więc wymaga zgody człowieka.
8. **Testy** w `backend/tests/<moduł>/` (`__init__.py`, `test_<moduł>_api.py`) na fixtures `api_client` i `db_session`; patrz `testing.md`. Uruchom cały zestaw z `TEST_MARIADB_URL`.
9. **Dokumentacja**: sekcja modułu w `API.md` (tabela endpointów i reguły), w razie potrzeby `DB.md`, oraz `docs/backend/endpoints.md` i `docs/backend/domain-rules.md`. `PLAN.md` zmieniaj tylko na wyraźną prośbę człowieka.

## Typowe wzorce

- Autor/właściciel: pobierz rekord (404), porównaj `user_id`/`author_id`/`created_by` z `user.id` (403).
- Wyścigi przy unikalności: sprawdź istnienie przed zapisem (409), a `IntegrityError` przy `flush`/`commit` też zamień na 409 (`db.rollback()` przed rzuceniem).
- Liczniki i sumy w bazie: `update(Model).values(col=Model.col + n)`, a przy zmianie zależnej od stanu blokada `with_for_update()`.
- Surowy SQL: `text(...)` z nazwanymi parametrami; listy przez `bindparam("ids", expanding=True)`. Nie wstawiaj danych użytkownika do f-stringów.
- Katalog i instrukcje: zawsze `deleted_at IS NULL` przy odczycie.

## Git (z `CLAUDE.md`)

- Pracuj tylko na branchu osoby, z którą pracujesz. Nigdy nie pushuj na `main` ani `master`.
- Bez merge'y, rebase'ów cudzych branchy, otwierania i scalania PR-ów bez prośby. Bez force-pusha.
- Jeden commit = jedna logiczna zmiana (np. osobno tabela w schemacie, osobno moduł z testami, osobno `API.md`). Commituj zaraz po skończeniu kawałka, nie jednym zbiorczym commitem.
- Wiadomość commita: jedna linia po polsku, co zostało zmienione (wzór z historii: `API: ...`, `Baza: ...`, `API.md: ...`).
- Żadnych linii `Co-Authored-By`, podpisów „Generated with…” ani innych dopisków o AI w commitach i PR-ach.
