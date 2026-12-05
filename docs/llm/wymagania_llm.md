# Moduł LLM (asystent Q&A): co dostarcza i czego wymaga

Dla zespołu, a zwłaszcza osoby lub agenta pracującego na `kamil_ai` (moduł VLM i `backend/app/main.py`). Opisuje, co jest gotowe po stronie LLM i co jest wymagane, żeby po scaleniu `kamil_llm` asystent działał w tej samej aplikacji FastAPI. Kontrakt endpointów: [`api_contract.md`](./api_contract.md).

## Do zrobienia po powstaniu głównego backendu

Poniższe prace integracyjne są celowo odłożone do momentu powstania docelowego `main.py` i spięcia modułów:

1. Dodanie `backend/app/modules/assistant/router.py` (`GET /api/assistant/status`, `POST /api/assistant/ask`) i podpięcie modułu w gotowym `main.py` z `FARTEK-API` (`lifespan` z niezależnym zamykaniem zasobów w `try/finally`, obsługa `RequestValidationError` dla `/api/assistant`).
2. Implementacja `MariaDBKnowledgeLookup` na `aiomysql` (z `autocommit=True`, `pool_recycle=1800`, `init_command="SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci"`, `deleted_at IS NULL` na 6 tabelach z `db/schema.sql`, `trust_points` / `trust_rank` z `app.core.trust`, `aclose()`).
3. Rate limiting per-IP na `POST /api/assistant/ask` oraz rozdzielenie klucza API NVIDIA NIM od VLM.
4. **Proponowanie projektów DIY z zapasu użytkownika (Etap 5):** pobranie bieżącego użytkownika przez wspólną zależność `CurrentUser` / `OptionalUser` z `app.core.deps` (nagłówek `X-User` w MVP, później docelowe logowanie) oraz reużycie gotowego modułu `backend/app/modules/inventory/stock.py` (`USER_STOCK_CTE`, `REQUIREMENTS_CTE`, `user_stock()`, `public_holders()`) i logiki `/api/inventory/buildable` + `/api/instructions/{id}/missing` (podział na projekty 100% wykonalne oraz z brakiem 1–2 części, z zachowaniem reguł widoczności `is_public` i opcjonalnym wskazaniem publicznych `listings`).

## 0. Podsumowanie

**Strona LLM dostarcza (branch `kamil_llm`):**
- moduł `backend/app/modules/assistant/`: konfiguracja, schematy, klient NVIDIA NIM, prompt, wyszukiwanie w bazie (`AssistantKnowledgeLookup` + implementacja w pamięci), serwis, mapowanie błędów na kontrakt API, `create_assistant_service()`;
- 110 testów w `backend/tests/assistant/` bez wywołań sieci;
- `backend/scripts/eval_llm.py` do ręcznych testów na NIM, z danymi demo zamiast bazy;
- przetestowany kod routera i zmian w `main.py` (punkt 2), do wklejenia po stronie aplikacji.

**Do działania LLM wymagane jest:**

| Co | Kto | Gdzie |
|---|---|---|
| `router.py` asystenta i 4 zmiany w `main.py` | strona VLM / `main.py` | punkt 2 |
| `ASSISTANT_ENABLED=true`, `LLM_API_KEY=nvapi-...` w `backend/.env` | osoba stawiająca serwer | punkt 3 |
| Implementacja `AssistantKnowledgeLookup` dla MariaDB | strona LLM, po wyborze sterownika lub ORM przez zespół | punkt 6 |
| Decyzja o wspólnych kodach błędów (`ai_*` vs `assistant_*`) | zespół | punkt 4 |

Bez bazy asystent działa, ale odpowiada tylko z wiedzy ogólnej (`sources: []`).

## 1. Stan scalenia

`kamil_llm` dodaje tylko nowe pliki (`backend/app/modules/assistant/`, `backend/tests/assistant/`, `backend/scripts/eval_llm.py`, `backend/scripts/assistant_demo_data.json`, `docs/llm/*.md`) oraz sekcję na końcu `backend/.env.example`. Nie zmienia modułu `identification/`, `main.py`, `pyproject.toml` ani `uv.lock`.

Sprawdzone `git merge-tree` (bez robienia merge'a):

| Cel | Konflikty | Testy na wyniku scalenia |
|---|---|---|
| `origin/kamil_ai` (`594297d`, VLM etap 3) | brak | 159 przechodzi; z routerem z punktu 2: 166 |
| `origin/master` | brak | (nie dotyczy routera, brak FastAPI na `master`) |

Niezacommitowane zmiany w katalogu roboczym `kamil_ai` (m.in. `pyproject.toml`, `router.py` VLM) nie były sprawdzane. Przed scaleniem warto je zacommitować i powtórzyć `uv run pytest`.

## 2. Wymagane zmiany po stronie VLM / `main.py`

Asystent nie ma własnego `main.py` ani zależności od FastAPI. Podpięcie robi się wzorem `setup_identification` / `shutdown_identification`. Kod poniżej był uruchomiony na wyniku scalenia z `594297d`: 166 testów, a także jedno zapytanie przez całą aplikację do prawdziwego NVIDIA NIM (`200`, 3,2 s).

### 2.1. Nowy plik `backend/app/modules/assistant/router.py`

```python
"""Router FastAPI oraz helpery cyklu życia dla modułu asystenta Q&A (LLM)."""

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.responses import JSONResponse

from app.modules.assistant.config import AssistantSettings, get_assistant_settings
from app.modules.assistant.errors import map_assistant_error
from app.modules.assistant.knowledge import AssistantKnowledgeLookup
from app.modules.assistant.schemas import AskRequest, AskResponse, StatusResponse
from app.modules.assistant.service import AssistantService, create_assistant_service

router = APIRouter(prefix="/api/assistant", tags=["assistant"])

_ERROR_SCHEMA = {
    "content": {
        "application/json": {
            "schema": {
                "type": "object",
                "properties": {"error": {"type": "string"}, "message": {"type": "string"}},
                "required": ["error", "message"],
            }
        }
    }
}


def setup_assistant(
    app: FastAPI,
    *,
    settings: AssistantSettings | None = None,
    knowledge: AssistantKnowledgeLookup | None = None,
    service: AssistantService | None = None,
) -> None:
    """Rejestruje singleton serwisu asystenta w `app.state` (wołać w lifespan)."""
    app.state.assistant_service = service or create_assistant_service(
        settings or get_assistant_settings(), knowledge=knowledge
    )


async def shutdown_assistant(app: FastAPI) -> None:
    """Zwalnia klienta HTTP asystenta przy zamykaniu aplikacji."""
    service: AssistantService | None = getattr(app.state, "assistant_service", None)
    if service is not None:
        await service.aclose()


def get_assistant_service(request: Request) -> AssistantService:
    service: AssistantService | None = getattr(request.app.state, "assistant_service", None)
    if service is None:
        raise RuntimeError("Moduł asystenta nie został zainicjalizowany w lifespan aplikacji.")
    return service


@router.get("/status", response_model=StatusResponse, summary="Status asystenta Q&A")
async def get_assistant_status(
    service: AssistantService = Depends(get_assistant_service),
) -> StatusResponse:
    return service.status()


@router.post(
    "/ask",
    response_model=AskResponse,
    responses={code: {"description": desc, **_ERROR_SCHEMA} for code, desc in (
        (422, "Błąd walidacji żądania"),
        (502, "Błąd dostawcy LLM"),
        (503, "Asystent wyłączony lub zajęty"),
        (504, "Przekroczono czas odpowiedzi LLM"),
    )},
    summary="Zadaj pytanie asystentowi Q&A",
)
async def ask_assistant(
    request: AskRequest,
    service: AssistantService = Depends(get_assistant_service),
) -> AskResponse | JSONResponse:
    try:
        return await service.ask(request)
    except Exception as exc:
        info = map_assistant_error(exc)
        if info is None:
            raise
        return JSONResponse(
            status_code=info.status_code, content=info.body, headers=info.headers or None
        )
```

### 2.2. Zmiany w `backend/app/main.py`

Cztery rzeczy: import, `setup_assistant` / `shutdown_assistant` w `lifespan`, `include_router` i rozszerzenie handlera `RequestValidationError` o `/api/assistant`. Bez tego ostatniego błędy walidacji asystenta wracałyby w formacie FastAPI (`{"detail": [...]}`) zamiast `{"error": "validation_error", ...}`.

```diff
--- a/backend/app/main.py
+++ b/backend/app/main.py
@@ -8,6 +8,11 @@
 from fastapi.exceptions import RequestValidationError
 from fastapi.responses import JSONResponse, Response
 
+from app.modules.assistant.router import (
+    router as assistant_router,
+    setup_assistant,
+    shutdown_assistant,
+)
 from app.modules.identification.ai.base import IdentificationProvider
 from app.modules.identification.catalog import CatalogLookup
 from app.modules.identification.config import IdentificationSettings
@@ -30,10 +35,12 @@
     @asynccontextmanager
     async def lifespan(app: FastAPI) -> AsyncIterator[None]:
         setup_identification(app, settings=settings, provider=provider, catalog=catalog)
+        setup_assistant(app)
         try:
             yield
         finally:
             await shutdown_identification(app)
+            await shutdown_assistant(app)
 
     application = FastAPI(
         title="Elektroświadomość API",
@@ -45,7 +52,7 @@
     async def _validation_exception_handler(
         request: Request, exc: RequestValidationError
     ) -> Response:
-        if request.url.path.startswith("/api/identification"):
+        if request.url.path.startswith(("/api/identification", "/api/assistant")):
             payload = IdentificationErrorResponse(
                 error="validation_error",
                 message="Nieprawidłowe dane żądania.",
@@ -57,6 +64,7 @@
         return await request_validation_exception_handler(request, exc)
 
     application.include_router(identification_router)
+    application.include_router(assistant_router)
 
     @application.get("/health", tags=["health"])
     async def health() -> dict[str, str]:
```

### 2.3. Testy API `backend/tests/assistant/test_assistant_router.py`

Korzystają z `tests/assistant/conftest.py` (jest już na `kamil_llm`), który czyści zmienne `ASSISTANT_*` / `LLM_*` z powłoki.

```python
"""Testy API asystenta (router + main.py) na TestClient i fake providerze."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.modules.assistant.ai.base import LLMBusyError, LLMModelGoneError
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import ComponentInfo, InMemoryKnowledgeLookup
from app.modules.assistant.schemas import LLMResult
from app.modules.assistant.service import AssistantService


@pytest.fixture(autouse=True)
def _without_local_env_file(monkeypatch, tmp_path) -> None:
    # create_app() czyta backend/.env z katalogu roboczego; testy startują bez niego.
    # Zmienne ASSISTANT_*/LLM_* z powłoki czyści tests/assistant/conftest.py.
    monkeypatch.chdir(tmp_path)


class FakeProvider:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error

    async def complete(self, messages: list[dict[str, Any]]) -> LLMResult:
        if self.error:
            raise self.error
        return LLMResult(answer="NE555 to timer.", model="fake")

    async def aclose(self) -> None:
        return None


def _service(provider: FakeProvider | None = None, **settings: Any) -> AssistantService:
    base = AssistantSettings(_env_file=None, assistant_enabled=True, llm_api_key="test")
    kb = InMemoryKnowledgeLookup(components=[ComponentInfo(id=1, part_number="NE555", name="Timer")])
    return AssistantService(base.model_copy(update=settings), provider or FakeProvider(), kb)


def _ask(service: AssistantService, payload: dict[str, Any]):
    app = create_app()
    with TestClient(app) as client:
        app.state.assistant_service = service
        return client.post("/api/assistant/ask", json=payload)


def test_status() -> None:
    app = create_app()
    with TestClient(app) as client:
        app.state.assistant_service = _service()
        assert client.get("/api/assistant/status").json() == {
            "enabled": True,
            "provider_type": "cloud",
            "max_question_chars": 1000,
        }


def test_ask_returns_answer_and_sources() -> None:
    response = _ask(_service(), {"question": "Do czego NE555?"})
    assert response.status_code == 200
    body = response.json()
    assert body["answer"] == "NE555 to timer."
    assert body["sources"][0] == {"type": "component", "id": 1, "title": "NE555 — Timer", "url": None}


def test_disabled_returns_503() -> None:
    response = _ask(_service(assistant_enabled=False), {"question": "Do czego NE555?"})
    assert response.status_code == 503
    assert response.json()["error"] == "assistant_disabled"


def test_validation_errors_use_common_format() -> None:
    blank = _ask(_service(), {"question": "  "})
    too_long = _ask(_service(), {"question": "a" * 1001})
    bad_history = _ask(_service(), {"question": "x?", "history": [{"role": "assistant", "content": "y"}]})
    for response in (blank, too_long, bad_history):
        assert response.status_code == 422
        assert response.json()["error"] == "validation_error"


def test_busy_sets_retry_after() -> None:
    response = _ask(_service(FakeProvider(LLMBusyError("429", retry_after=7))), {"question": "NE555?"})
    assert response.status_code == 503
    assert response.headers["Retry-After"] == "7"
    assert response.json()["error"] == "assistant_busy"


def test_gone_model_returns_502() -> None:
    error = LLMModelGoneError("410", status_code=410)
    response = _ask(_service(FakeProvider(error)), {"question": "NE555?"})
    assert response.status_code == 502
    assert response.json()["error"] == "assistant_upstream_error"


def test_app_starts_with_assistant_disabled_by_default() -> None:
    app = create_app()
    with TestClient(app) as client:
        assert client.get("/health").json() == {"status": "ok"}
        assert client.get("/api/assistant/status").json()["enabled"] is False
```

## 3. Konfiguracja i limity NVIDIA NIM

- **Wspólny klucz = wspólny limit.** Jeśli `VLM_API_KEY` i `LLM_API_KEY` to ten sam klucz `nvapi-...`, oba moduły dzielą limit darmowego konta (ok. 40 zapytań/min wg forum NVIDIA). Oba moduły zamieniają `429` na `503` z `Retry-After`, więc limit nie wywraca backendu. Na demo z większym ruchem lepiej mieć osobne klucze.
- **Thinking w modelach NIM.** Asystent wysyła `chat_template_kwargs: {"enable_thinking": false}` (`LLM_ENABLE_THINKING=false`). Bez tego `nemotron-3.5-super-vl-120b-a12b` odpowiadał dziesiątki sekund albo zużywał `max_tokens` na rozumowanie i zwracał pustą treść. `OpenAICompatibleVLMProvider` dziś tego parametru nie wysyła. Jeśli VLM będzie używał tego modelu na NIM (`docs/vlm/plan.md`, sekcja 5), warto dodać ten sam przełącznik.
- **`.env.example`.** Po scaleniu są w nim obie sekcje: VLM na początku, `ASSISTANT_*` / `LLM_*` na końcu. Git scala je bez konfliktu.
- **Testy.** Katalogi testów nie mają `__init__.py`, więc nazwy plików muszą być unikalne w całym `tests/`. Pliki asystenta mają prefiks `test_assistant_*`, a VLM nie powinien go używać.

## 4. Kody błędów

VLM zwraca `ai_disabled`, `ai_busy`, `ai_upstream_error`, `ai_timeout`, a asystent `assistant_disabled`, `assistant_busy`, `assistant_upstream_error`, `assistant_timeout` (`docs/llm/plan.md`). Format `{"error", "message"}` i kody HTTP są takie same. Ujednolicenie nazw to decyzja zespołu i po stronie asystenta zmienia tylko `errors.py`.

## 5. Przepływ VLM → asystent

Backendowego połączenia między modułami nie ma i nie jest potrzebne. Aplikacja po `/api/identification/identify` może otworzyć czat i wysłać `matched_component_id` / `matched_device_id` z wyniku jako `component_id` / `device_id` w `POST /api/assistant/ask`. Asystent sam pobierze rekord z bazy i dołączy go do kontekstu.

## 6. Warstwa MariaDB (wspólna dla obu modułów)

Asystent ma `AssistantKnowledgeLookup` (`knowledge.py`), a VLM ma `CatalogLookup`. Obie implementacje dla MariaDB czekają na spięcie z docelowym backendem; sterownik `aiomysql` jest już w `backend/pyproject.toml`. Ustalenia z testu na działającej bazie (`baza-bit-fest-repo`, MariaDB 11.4):

- **Kolacja połączenia.** Tabele mają `utf8mb4_unicode_ci`, a domyślna kolacja klienta MariaDB 11.4 to `utf8mb4_uca1400_ai_ci`. Porównanie parametru z kolumną (`INSTR`, `LOCATE`) kończy się błędem `1267 Illegal mix of collations`. Połączenie musi ustawić `SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci` albo odpowiednią opcję sterownika.
- **Tylko odczyt.** Użytkownik `roman` ma `ALL PRIVILEGES`. Plan obu modułów zakłada tylko odczyt, więc warto rozważyć osobnego użytkownika z samym `SELECT`.
- **Wyszukiwanie urządzeń po nazwie.** 20 z 50 modeli w bazie nie ma cyfr (np. `PineTime`, `Turris Omnia`). Asystent dopasowuje je, sprawdzając, czy znormalizowana nazwa występuje w pytaniu (`REGEXP_REPLACE(LOWER(kolumna), '[[:space:]_./-]+', '')`). Zapytanie sprawdzone na żywej bazie dało ten sam wynik co implementacja w pamięci.
