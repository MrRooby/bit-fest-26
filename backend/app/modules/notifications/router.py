"""Endpointy modułu `notifications` (patrz API.md): powiadomienia liczone z istniejących tabel."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Paging
from app.modules.notifications import service
from app.modules.notifications.schemas import NotificationPage

router = APIRouter(prefix="/api", tags=["notifications"])

_SINCE = Query(description="Od kiedy liczyć ceny i nowe ogłoszenia; domyślnie ostatnie 7 dni.")


@router.get("/notifications", response_model=NotificationPage)
async def list_notifications(
    user: CurrentUser,
    db: DbSession,
    page: Paging,
    since: Annotated[datetime | None, _SINCE] = None,
) -> NotificationPage:
    """Nowe wiadomości, nowe mediany cen moich przedmiotów i oferty tego, czego szukam (najnowsze pierwsze)."""
    return await service.list_notifications(db, user, since, page)
