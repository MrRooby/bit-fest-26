"""Router FastAPI oraz helpery cyklu życia dla modułu identyfikacji VLM."""

import asyncio
from collections import deque
import logging
import math
from pathlib import Path
import tempfile
import time
from typing import cast

from fastapi import APIRouter, Depends, FastAPI, File, Form, Request, UploadFile, status
from fastapi.responses import JSONResponse

from app.core.knowledge_index import (
    KnowledgeIndex,
    KnowledgeIndexSettings,
    MariaDBKnowledgeSource,
    create_embedding_provider,
    get_knowledge_index_settings,
)
from app.modules.identification.ai.base import (
    IdentificationProvider,
    VLMBusyError,
    VLMProviderError,
    VLMResponseParseError,
    VLMTimeoutError,
)
from app.modules.identification.ai.fallback_provider import FallbackVLMProvider
from app.modules.identification.ai.vlm_provider import OpenAICompatibleVLMProvider
from app.modules.identification.catalog import CatalogLookup, NullCatalogLookup
from app.modules.identification.config import (
    IdentificationSettings,
    get_identification_settings,
)
from app.modules.identification.image_utils import (
    ImageTooLargeError,
    ImageValidationError,
    UnsupportedImageFormatError,
)
from app.modules.identification.indexed_catalog import IndexedCatalogLookup
from app.modules.identification.mariadb_catalog import MariaDBCatalogLookup
from app.modules.identification.schemas import (
    IdentificationErrorResponse,
    IdentificationResponse,
    IdentificationStatusResponse,
    ScanType,
)
from app.modules.identification.service import (
    IdentificationDisabledError,
    IdentificationService,
)

logger = logging.getLogger(__name__)

_READ_CHUNK_BYTES = 64 * 1024
_RATE_LIMIT_WINDOW_SECONDS = 60.0

router = APIRouter(prefix="/api/identification", tags=["identification"])


def _error_response(
    status_code: int,
    code: str,
    message: str,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = IdentificationErrorResponse(error=code, message=message).model_dump()
    return JSONResponse(status_code=status_code, content=body, headers=headers)


def _check_rate_limit(request: Request, limit_per_minute: int) -> int | None:
    """Sprawdza limit zapytań w oknie 60 s per IP; zwraca Retry-After (s) przy przekroczeniu."""
    if limit_per_minute <= 0:
        return None

    buckets: dict[str, deque[float]] | None = getattr(
        request.app.state, "identification_rate_limiter", None
    )
    if buckets is None:
        buckets = {}
        request.app.state.identification_rate_limiter = buckets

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


async def _read_upload_with_limit(file: UploadFile, max_size_mb: int) -> bytes:
    """Wczytuje plik porcjami do pamięci i natychmiast przerywa po przekroczeniu limitu."""
    max_bytes = max_size_mb * 1024 * 1024
    chunks: list[bytes] = []
    total = 0

    while True:
        chunk = await file.read(_READ_CHUNK_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ImageTooLargeError(
                f"Obraz przekracza maksymalny rozmiar {max_size_mb} MB."
            )
        chunks.append(chunk)

    return b"".join(chunks)


def _start_index(index: KnowledgeIndex) -> None:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        logger.warning("Brak działającej pętli asyncio: indeks wiedzy nie zostanie uruchomiony.")
        return
    index.start()


def setup_identification(
    app: FastAPI,
    *,
    settings: IdentificationSettings | None = None,
    provider: IdentificationProvider | None = None,
    catalog: CatalogLookup | None = None,
    knowledge_index: KnowledgeIndex | None = None,
    index_settings: KnowledgeIndexSettings | None = None,
) -> None:
    """Rejestruje singleton providera VLM, katalog oraz serwis identyfikacji w `app.state`."""
    resolved_settings = settings or get_identification_settings()
    temp_dir = (resolved_settings.identification_temp_dir or "").strip()
    if temp_dir:
        temp_path = Path(temp_dir)
        temp_path.mkdir(parents=True, exist_ok=True)
        tempfile.tempdir = str(temp_path)

    owns_provider = provider is None
    owns_catalog = catalog is None
    owns_index = False
    resolved_index: KnowledgeIndex | None = None

    if provider is not None:
        resolved_provider: IdentificationProvider = provider
    else:
        primary = OpenAICompatibleVLMProvider(resolved_settings)
        fallback_settings = resolved_settings.build_fallback_settings()
        if fallback_settings is not None:
            fallback = OpenAICompatibleVLMProvider(fallback_settings)
            resolved_provider = FallbackVLMProvider(
                primary,
                fallback,
                primary_model=resolved_settings.vlm_model,
                fallback_model=fallback_settings.vlm_model,
            )
        else:
            resolved_provider = primary

    if catalog is not None:
        resolved_catalog: CatalogLookup = catalog
    elif db_url := (resolved_settings.database_url or "").strip():
        base = MariaDBCatalogLookup.from_url(db_url)
        resolved_catalog = base
        resolved_index = knowledge_index or getattr(app.state, "knowledge_index", None)
        if resolved_index is None and resolved_settings.identification_enabled:
            idx_settings = index_settings or get_knowledge_index_settings()
            resolved_index = KnowledgeIndex(
                idx_settings,
                MariaDBKnowledgeSource(base.get_pool),
                create_embedding_provider(idx_settings),
            )
            owns_index = True
            _start_index(resolved_index)
        if resolved_index is not None:
            resolved_catalog = IndexedCatalogLookup(base, resolved_index)
    else:
        resolved_catalog = NullCatalogLookup()

    app.state.identification_provider = resolved_provider
    app.state.identification_owns_provider = owns_provider
    app.state.identification_catalog = resolved_catalog
    app.state.identification_owns_catalog = owns_catalog
    app.state.identification_owns_knowledge_index = owns_index
    if owns_index:
        app.state.knowledge_index = resolved_index
    app.state.identification_rate_limiter = {}
    app.state.identification_service = IdentificationService(
        settings=resolved_settings,
        provider=resolved_provider,
        catalog=resolved_catalog,
    )


async def shutdown_identification(app: FastAPI) -> None:
    """Zwalnia zasoby providera VLM, indeksu wiedzy oraz katalogu przy zamykaniu aplikacji."""
    provider: IdentificationProvider | None = getattr(
        app.state, "identification_provider", None
    )
    owns_provider: bool = getattr(app.state, "identification_owns_provider", True)
    catalog = getattr(app.state, "identification_catalog", None)
    owns_catalog: bool = getattr(app.state, "identification_owns_catalog", True)
    owns_index: bool = getattr(app.state, "identification_owns_knowledge_index", False)
    index: KnowledgeIndex | None = getattr(app.state, "knowledge_index", None)

    try:
        if provider is not None and owns_provider:
            await provider.aclose()
    finally:
        try:
            if index is not None and owns_index:
                await index.aclose()
                app.state.knowledge_index = None
        finally:
            if catalog is not None and owns_catalog and hasattr(catalog, "aclose"):
                await catalog.aclose()


def get_identification_service(request: Request) -> IdentificationService:
    """Dependency pobierające skonfigurowany `IdentificationService` z `app.state`."""
    service: IdentificationService | None = getattr(
        request.app.state, "identification_service", None
    )
    if service is None:
        raise RuntimeError(
            "Moduł identyfikacji nie został zainicjalizowany w lifespan aplikacji."
        )
    return service


@router.get(
    "/status",
    response_model=IdentificationStatusResponse,
    summary="Status dostępności modułu identyfikacji VLM",
)
async def get_identification_status(
    service: IdentificationService = Depends(get_identification_service),
) -> IdentificationStatusResponse:
    """Zwraca informację, czy identyfikacja AI jest włączona oraz jej limity."""
    return service.get_status()


@router.post(
    "/identify",
    response_model=IdentificationResponse,
    responses={
        413: {"model": IdentificationErrorResponse, "description": "Plik zbyt duży"},
        415: {"model": IdentificationErrorResponse, "description": "Nieobsługiwany format obrazu"},
        422: {"model": IdentificationErrorResponse, "description": "Błąd walidacji żądania"},
        429: {"model": IdentificationErrorResponse, "description": "Przekroczono limit zapytań"},
        502: {"model": IdentificationErrorResponse, "description": "Błąd dostawcy VLM"},
        503: {"model": IdentificationErrorResponse, "description": "Moduł wyłączony lub zajęty"},
        504: {"model": IdentificationErrorResponse, "description": "Przekroczono czas odpowiedzi VLM"},
    },
    summary="Rozpoznaj komponenty PCB lub urządzenie ze zdjęcia",
)
async def identify_image(
    request: Request,
    file: UploadFile = File(...),
    scan_type: str = Form("pcb"),
    service: IdentificationService = Depends(get_identification_service),
) -> IdentificationResponse | JSONResponse:
    """Analizuje przesłane zdjęcie w pamięci (bez zapisu na dysk) i dopasowuje do katalogu."""
    try:
        if not service.settings.identification_enabled:
            return _error_response(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "ai_disabled",
                "Moduł identyfikacji AI jest wyłączony na tym serwerze.",
            )

        retry_after = _check_rate_limit(
            request, service.settings.identification_rate_limit_per_minute
        )
        if retry_after is not None:
            return _error_response(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "rate_limited",
                "Zbyt wiele zapytań. Spróbuj ponownie za chwilę.",
                headers={"Retry-After": str(retry_after)},
            )

        if scan_type not in ("pcb", "device"):
            return _error_response(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "validation_error",
                "Nieprawidłowy tryb skanowania. Dozwolone wartości: pcb, device.",
            )

        raw_bytes = await _read_upload_with_limit(
            file, service.settings.identification_max_image_mb
        )
        return await service.identify(raw_bytes, cast(ScanType, scan_type))
    except IdentificationDisabledError:
        return _error_response(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "ai_disabled",
            "Moduł identyfikacji AI jest wyłączony na tym serwerze.",
        )
    except ImageTooLargeError as exc:
        return _error_response(
            status.HTTP_413_CONTENT_TOO_LARGE,
            "image_too_large",
            str(exc),
        )
    except UnsupportedImageFormatError as exc:
        return _error_response(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            "unsupported_image",
            str(exc),
        )
    except ImageValidationError as exc:
        return _error_response(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "validation_error",
            str(exc),
        )
    except VLMBusyError as exc:
        retry_after = str(max(1, int(round(service.settings.vlm_queue_timeout_seconds))))
        return _error_response(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "ai_busy",
            str(exc),
            headers={"Retry-After": retry_after},
        )
    except VLMTimeoutError:
        return _error_response(
            status.HTTP_504_GATEWAY_TIMEOUT,
            "ai_timeout",
            "Przekroczono limit czasu oczekiwania na odpowiedź modelu AI.",
        )
    except (VLMResponseParseError, VLMProviderError) as exc:
        logger.warning("Błąd upstream VLM (%s): %s", type(exc).__name__, exc)
        return _error_response(
            status.HTTP_502_BAD_GATEWAY,
            "ai_upstream_error",
            "Usługa rozpoznawania AI zwróciła nieprawidłową odpowiedź.",
        )
    finally:
        await file.close()
