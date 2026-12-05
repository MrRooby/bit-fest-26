"""Router FastAPI oraz helpery cyklu życia dla modułu identyfikacji VLM."""

import logging
from typing import cast

from fastapi import APIRouter, Depends, FastAPI, File, Form, Request, UploadFile, status
from fastapi.responses import JSONResponse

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

router = APIRouter(prefix="/api/identification", tags=["identification"])


def _error_response(
    status_code: int,
    code: str,
    message: str,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = IdentificationErrorResponse(error=code, message=message).model_dump()
    return JSONResponse(status_code=status_code, content=body, headers=headers)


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


def setup_identification(
    app: FastAPI,
    *,
    settings: IdentificationSettings | None = None,
    provider: IdentificationProvider | None = None,
    catalog: CatalogLookup | None = None,
) -> None:
    """Rejestruje singleton providera VLM, katalog oraz serwis identyfikacji w `app.state`."""
    resolved_settings = settings or get_identification_settings()
    owns_provider = provider is None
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
    elif resolved_settings.database_url:
        resolved_catalog = MariaDBCatalogLookup.from_url(resolved_settings.database_url)
    else:
        resolved_catalog = NullCatalogLookup()

    app.state.identification_provider = resolved_provider
    app.state.identification_owns_provider = owns_provider
    app.state.identification_catalog = resolved_catalog
    app.state.identification_service = IdentificationService(
        settings=resolved_settings,
        provider=resolved_provider,
        catalog=resolved_catalog,
    )


async def shutdown_identification(app: FastAPI) -> None:
    """Zwalnia zasoby providera VLM oraz katalogu przy zamykaniu aplikacji FastAPI."""
    provider: IdentificationProvider | None = getattr(
        app.state, "identification_provider", None
    )
    if provider is not None:
        await provider.aclose()

    catalog = getattr(app.state, "identification_catalog", None)
    if catalog is not None and hasattr(catalog, "aclose"):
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
        502: {"model": IdentificationErrorResponse, "description": "Błąd dostawcy VLM"},
        503: {"model": IdentificationErrorResponse, "description": "Moduł wyłączony lub zajęty"},
        504: {"model": IdentificationErrorResponse, "description": "Przekroczono czas odpowiedzi VLM"},
    },
    summary="Rozpoznaj komponenty PCB lub urządzenie ze zdjęcia",
)
async def identify_image(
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
