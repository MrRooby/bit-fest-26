"""Minimalny punkt wejścia aplikacji FastAPI dla backendu Elektroświadomość."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

from app.modules.identification.ai.base import IdentificationProvider
from app.modules.identification.catalog import CatalogLookup
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.router import (
    router as identification_router,
    setup_identification,
    shutdown_identification,
)
from app.modules.identification.schemas import IdentificationErrorResponse


def create_app(
    *,
    settings: IdentificationSettings | None = None,
    provider: IdentificationProvider | None = None,
    catalog: CatalogLookup | None = None,
) -> FastAPI:
    """Tworzy skonfigurowaną instancję FastAPI z podpiętym modułem identyfikacji."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        setup_identification(app, settings=settings, provider=provider, catalog=catalog)
        try:
            yield
        finally:
            await shutdown_identification(app)

    application = FastAPI(
        title="Elektroświadomość API",
        version="0.1.0",
        lifespan=lifespan,
    )

    @application.exception_handler(RequestValidationError)
    async def _validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> Response:
        if request.url.path.startswith("/api/identification"):
            payload = IdentificationErrorResponse(
                error="validation_error",
                message="Nieprawidłowe dane żądania.",
            ).model_dump()
            return JSONResponse(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                content=payload,
            )
        return await request_validation_exception_handler(request, exc)

    application.include_router(identification_router)

    @application.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
