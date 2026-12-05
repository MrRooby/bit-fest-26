"""Minimalny punkt wejścia aplikacji FastAPI dla backendu Elektroświadomość."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import AssistantKnowledgeLookup
from app.modules.assistant.router import (
    router as assistant_router,
    setup_assistant,
    shutdown_assistant,
)
from app.modules.assistant.service import AssistantService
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
    assistant_settings: AssistantSettings | None = None,
    assistant_knowledge: AssistantKnowledgeLookup | None = None,
    assistant_service: AssistantService | None = None,
) -> FastAPI:
    """Tworzy skonfigurowaną instancję FastAPI z podpiętymi modułami AI."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            setup_identification(app, settings=settings, provider=provider, catalog=catalog)
            setup_assistant(
                app,
                settings=assistant_settings,
                knowledge=assistant_knowledge,
                service=assistant_service,
            )
            yield
        finally:
            try:
                await shutdown_identification(app)
            finally:
                await shutdown_assistant(app)

    application = FastAPI(
        title="Elektroświadomość API",
        version="0.1.0",
        lifespan=lifespan,
    )

    @application.exception_handler(RequestValidationError)
    async def _validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> Response:
        if request.url.path.startswith(("/api/identification", "/api/assistant")):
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
    application.include_router(assistant_router)

    @application.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
