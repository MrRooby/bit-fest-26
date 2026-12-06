"""Minimalny punkt wejścia aplikacji FastAPI dla backendu Elektroświadomość."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from app.core.config import get_settings
from app.core.db import dispose_engine
from app.core.knowledge_index import KnowledgeIndex
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import AssistantKnowledgeLookup
from app.modules.assistant.router import (
    router as assistant_router,
    setup_assistant,
    shutdown_assistant,
)
from app.modules.assistant.service import AssistantService
from app.modules.catalog.router import router as catalog_router
from app.modules.forum.router import router as forum_router
from app.modules.identification.ai.base import IdentificationProvider
from app.modules.identification.catalog import CatalogLookup
from app.modules.identification.config import IdentificationSettings
from app.modules.identification.router import (
    router as identification_router,
    setup_identification,
    shutdown_identification,
)
from app.modules.identification.schemas import IdentificationErrorResponse
from app.modules.images.router import router as images_router
from app.modules.instructions.router import router as instructions_router
from app.modules.inventory.router import router as inventory_router
from app.modules.listings.router import router as listings_router
from app.modules.messages.router import router as messages_router
from app.modules.notifications.router import router as notifications_router
from app.modules.prices.jobs import start_price_job, stop_price_job
from app.modules.prices.router import router as prices_router
from app.modules.sync.router import router as sync_router
from app.modules.users.router import router as users_router
from app.modules.votes.router import router as votes_router

API_VERSION = "0.1.0"

MODULE_ROUTERS = (
    users_router,
    catalog_router,
    instructions_router,
    inventory_router,
    listings_router,
    messages_router,
    forum_router,
    votes_router,
    prices_router,
    images_router,
    sync_router,
    notifications_router,
)


def create_app(
    *,
    settings: IdentificationSettings | None = None,
    provider: IdentificationProvider | None = None,
    catalog: CatalogLookup | None = None,
    assistant_settings: AssistantSettings | None = None,
    assistant_knowledge: AssistantKnowledgeLookup | None = None,
    assistant_service: AssistantService | None = None,
    knowledge_index: KnowledgeIndex | None = None,
) -> FastAPI:
    """Tworzy skonfigurowaną instancję FastAPI z podpiętymi modułami AI."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            setup_assistant(
                app,
                settings=assistant_settings,
                knowledge=assistant_knowledge,
                service=assistant_service,
                knowledge_index=knowledge_index,
            )
            setup_identification(
                app,
                settings=settings,
                provider=provider,
                catalog=catalog,
                knowledge_index=knowledge_index,
            )
            await start_price_job(app)
            yield
        finally:
            try:
                await stop_price_job(app)
            finally:
                try:
                    await shutdown_identification(app)
                finally:
                    try:
                        await shutdown_assistant(app)
                    finally:
                        await dispose_engine()

    application = FastAPI(
        title="Elektroświadomość API",
        version=API_VERSION,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Retry-After"],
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
    for module_router in MODULE_ROUTERS:
        application.include_router(module_router)

    @application.get("/api/server", tags=["server"])
    async def server_info() -> dict[str, str]:
        """Nazwa i wersja serwera (ekran wyboru serwera w aplikacji)."""
        return {"name": get_settings().server_name, "version": API_VERSION}

    @application.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
