"""Router FastAPI oraz helpery cyklu życia dla modułu asystenta Q&A (LLM)."""

import asyncio
from collections import deque
import logging
import math
import time
from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, Header, Request, status
from fastapi.responses import JSONResponse

from app.core.knowledge_index import (
    KnowledgeIndex,
    KnowledgeIndexSettings,
    MariaDBKnowledgeSource,
    create_embedding_provider,
    get_knowledge_index_settings,
)
from app.modules.assistant.config import AssistantSettings, get_assistant_settings
from app.modules.assistant.errors import map_assistant_error
from app.modules.assistant.indexed_knowledge import create_indexed_lookup
from app.modules.assistant.knowledge import (
    AssistantKnowledgeLookup,
    InventoryKnowledgeLookup,
    RecordsByIdLookup,
)
from app.modules.assistant.mariadb_knowledge import MariaDBKnowledgeLookup
from app.modules.assistant.schemas import AskRequest, AskResponse, StatusResponse
from app.modules.assistant.service import AssistantService, create_assistant_service

logger = logging.getLogger(__name__)

_RATE_LIMIT_WINDOW_SECONDS = 60.0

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


def _error_response(
    status_code: int,
    code: str,
    message: str,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": code, "message": message},
        headers=headers,
    )


def _check_rate_limit(request: Request, limit_per_minute: int) -> int | None:
    """Sprawdza limit zapytań w oknie 60 s per IP; zwraca Retry-After (s) przy przekroczeniu."""
    if limit_per_minute <= 0:
        return None

    buckets: dict[str, deque[float]] | None = getattr(
        request.app.state, "assistant_rate_limiter", None
    )
    if buckets is None:
        buckets = {}
        request.app.state.assistant_rate_limiter = buckets

    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    cutoff = now - _RATE_LIMIT_WINDOW_SECONDS

    stale_ips = [
        ip for ip, timestamps in buckets.items()
        if not timestamps or timestamps[-1] <= cutoff
    ]
    for ip in stale_ips:
        del buckets[ip]

    timestamps = buckets.get(client_ip)
    if timestamps is None:
        timestamps = deque()
        buckets[client_ip] = timestamps

    while timestamps and timestamps[0] <= cutoff:
        timestamps.popleft()

    if len(timestamps) >= limit_per_minute:
        return max(1, math.ceil(_RATE_LIMIT_WINDOW_SECONDS - (now - timestamps[0])))

    timestamps.append(now)
    return None


def create_knowledge_index(
    base: MariaDBKnowledgeLookup,
    settings: KnowledgeIndexSettings | None = None,
) -> KnowledgeIndex:
    """Indeks wiedzy na puli połączeń bazowego lookupu (bez drugiej puli do MariaDB)."""
    resolved = settings or get_knowledge_index_settings()
    return KnowledgeIndex(
        resolved,
        MariaDBKnowledgeSource(base.get_pool),
        create_embedding_provider(resolved),
    )


def _start_index(index: KnowledgeIndex) -> None:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        logger.warning("Brak działającej pętli asyncio: indeks wiedzy nie zostanie uruchomiony.")
        return
    index.start()


def setup_assistant(
    app: FastAPI,
    *,
    settings: AssistantSettings | None = None,
    knowledge: AssistantKnowledgeLookup | None = None,
    service: AssistantService | None = None,
    knowledge_index: KnowledgeIndex | None = None,
    index_settings: KnowledgeIndexSettings | None = None,
) -> None:
    """Rejestruje singleton serwisu asystenta oraz warstwę wiedzy w `app.state`.

    Wstrzyknięte `knowledge` / `service` (testy) są używane bez zmian. W przeciwnym razie,
    gdy jest `DATABASE_URL`, powstaje lookup MariaDB podpięty pod wspólny indeks wiedzy
    (`knowledge_index` z argumentu, z `app.state.knowledge_index` albo nowy, gdy asystent
    jest włączony). Warstwa B działa tylko przy `RAG_ENABLED=true`.
    """
    resolved_settings = settings or get_assistant_settings()
    resolved_index: KnowledgeIndex | None = None
    owns_index = False

    if service is not None:
        owns_service = False
        resolved_service = service
        resolved_knowledge = knowledge or service.knowledge
        owns_knowledge = False
    else:
        owns_service = True
        if knowledge is not None:
            resolved_knowledge = knowledge
            owns_knowledge = False
        elif db_url := (resolved_settings.database_url or "").strip():
            base = MariaDBKnowledgeLookup.from_url(db_url)
            resolved_knowledge = base
            owns_knowledge = True
            resolved_index = knowledge_index or getattr(app.state, "knowledge_index", None)
            can_index = isinstance(base, RecordsByIdLookup) and callable(
                getattr(base, "get_pool", None)
            )
            if resolved_index is None and resolved_settings.assistant_enabled and can_index:
                resolved_index = create_knowledge_index(base, index_settings)
                owns_index = True
                _start_index(resolved_index)
            if resolved_index is not None and isinstance(base, RecordsByIdLookup):
                resolved_knowledge = create_indexed_lookup(base, resolved_index)
        else:
            resolved_knowledge = None
            owns_knowledge = False
        resolved_service = create_assistant_service(
            resolved_settings, knowledge=resolved_knowledge
        )

    app.state.assistant_service = resolved_service
    app.state.assistant_owns_service = owns_service
    app.state.assistant_knowledge = resolved_knowledge
    app.state.assistant_owns_knowledge = owns_knowledge
    app.state.assistant_owns_knowledge_index = owns_index
    if owns_index:
        app.state.knowledge_index = resolved_index
    app.state.assistant_rate_limiter = {}


async def shutdown_assistant(app: FastAPI) -> None:
    """Zwalnia zasoby serwisu asystenta, indeksu wiedzy i warstwy wiedzy."""
    service: AssistantService | None = getattr(app.state, "assistant_service", None)
    owns_service: bool = getattr(app.state, "assistant_owns_service", True)
    knowledge = getattr(app.state, "assistant_knowledge", None)
    owns_knowledge: bool = getattr(app.state, "assistant_owns_knowledge", True)
    owns_index: bool = getattr(app.state, "assistant_owns_knowledge_index", False)
    index: KnowledgeIndex | None = getattr(app.state, "knowledge_index", None)

    try:
        if service is not None and owns_service:
            await service.aclose()
    finally:
        try:
            if index is not None and owns_index:
                await index.aclose()
                app.state.knowledge_index = None
        finally:
            if knowledge is not None and owns_knowledge and hasattr(knowledge, "aclose"):
                await knowledge.aclose()


def get_assistant_service(request: Request) -> AssistantService:
    """Dependency pobierające skonfigurowany `AssistantService` z `app.state`."""
    service: AssistantService | None = getattr(request.app.state, "assistant_service", None)
    if service is None:
        raise RuntimeError(
            "Moduł asystenta nie został zainicjalizowany w lifespan aplikacji."
        )
    return service


@router.get(
    "/status",
    response_model=StatusResponse,
    response_model_exclude_none=True,
    summary="Status asystenta Q&A",
)
async def get_assistant_status(
    service: AssistantService = Depends(get_assistant_service),
) -> StatusResponse:
    """Zwraca informację, czy asystent AI jest włączony oraz jego limity."""
    return service.status()


@router.post(
    "/ask",
    response_model=AskResponse,
    responses={
        code: {"description": desc, **_ERROR_SCHEMA}
        for code, desc in (
            (401, "Brak nagłówka X-User przy pytaniu o zapas użytkownika"),
            (404, "Nie znaleziono użytkownika o podanym nicku"),
            (422, "Błąd walidacji żądania"),
            (429, "Przekroczono limit zapytań"),
            (502, "Błąd dostawcy LLM"),
            (503, "Asystent wyłączony lub zajęty"),
            (504, "Przekroczono czas odpowiedzi LLM"),
        )
    },
    summary="Zadaj pytanie asystentowi Q&A",
)
async def ask_assistant(
    request: Request,
    payload: AskRequest,
    x_user: Annotated[str | None, Header(alias="X-User")] = None,
    service: AssistantService = Depends(get_assistant_service),
) -> AskResponse | JSONResponse:
    """Odpowiada na pytanie z kontekstem z bazy i opcjonalnym zapasem użytkownika."""
    if not service.is_ready:
        return _error_response(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "assistant_disabled",
            "Asystent AI jest wyłączony na tym serwerze.",
        )

    retry_after = _check_rate_limit(
        request, service.settings.assistant_rate_limit_per_minute
    )
    if retry_after is not None:
        return _error_response(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "rate_limited",
            "Zbyt wiele zapytań. Spróbuj ponownie za chwilę.",
            headers={"Retry-After": str(retry_after)},
        )

    resolved_user_id: int | None = None
    if payload.include_inventory:
        username = (x_user or "").strip()
        if not username:
            return _error_response(
                status.HTTP_401_UNAUTHORIZED,
                "unauthorized",
                "Brak nagłówka X-User z nickiem użytkownika.",
            )
        if isinstance(service.knowledge, InventoryKnowledgeLookup):
            try:
                resolved_user_id = await service.knowledge.resolve_user_id(username)
            except Exception as exc:
                # Awaria bazy przy weryfikacji nicku nie blokuje ogólnej odpowiedzi LLM.
                logger.warning(
                    "Nie udało się zweryfikować użytkownika %r w bazie (%s): %s",
                    username,
                    type(exc).__name__,
                    exc,
                )
                resolved_user_id = None
            else:
                if resolved_user_id is None:
                    return _error_response(
                        status.HTTP_404_NOT_FOUND,
                        "user_not_found",
                        f"Nie ma użytkownika {username!r}.",
                    )

    try:
        return await service.ask(payload, user_id=resolved_user_id)
    except Exception as exc:
        info = map_assistant_error(exc)
        if info is None:
            raise
        return JSONResponse(
            status_code=info.status_code,
            content=info.body,
            headers=info.headers or None,
        )
