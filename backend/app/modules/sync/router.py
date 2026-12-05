"""Endpointy modułu `sync` (patrz API.md): paczki do pracy lokalnej. Odczyt bez nagłówka `X-User`."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import DbSession
from app.modules.sync import service
from app.modules.sync.schemas import CatalogSync, InstructionsSync

router = APIRouter(prefix="/api", tags=["sync"])

_SINCE = Query(
    description="Znacznik `cursor` z poprzedniej odpowiedzi; bez niego zwracana jest całość (pierwsze pobranie)."
)


@router.get("/sync/catalog", response_model=CatalogSync)
async def sync_catalog(
    db: DbSession,
    since: Annotated[datetime | None, _SINCE] = None,
    images: Annotated[bool, Query(description="Dołącz zdjęcia komponentów i urządzeń (base64)")] = False,
) -> CatalogSync:
    """Zmiany w komponentach, urządzeniach, nazwach handlowych, EAN i zawartości urządzeń, razem z usuniętymi."""
    return await service.catalog_changes(db, since, images)


@router.get("/sync/instructions", response_model=InstructionsSync)
async def sync_instructions(
    db: DbSession,
    since: Annotated[datetime | None, _SINCE] = None,
) -> InstructionsSync:
    """Zmiany w instrukcjach i ich wymaganych komponentach, razem z usuniętymi."""
    return await service.instruction_changes(db, since)
