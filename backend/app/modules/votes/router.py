"""Endpointy modułu `votes` (patrz API.md): głosy zaufania na komponenty, urządzenia i ogłoszenia."""

from fastapi import APIRouter, status

from app.core.deps import CurrentUser, DbSession
from app.modules.votes import service
from app.modules.votes.schemas import VoteRequest, VoteResult

router = APIRouter(prefix="/api", tags=["votes"])


@router.post("/votes", response_model=VoteResult, status_code=status.HTTP_201_CREATED)
async def cast_vote(data: VoteRequest, user: CurrentUser, db: DbSession) -> VoteResult:
    """Głos zaufania. Jeden na treść (409), nie na własną (403), brak treści → 404."""
    return await service.cast_vote(db, user, data)


@router.delete("/votes", response_model=VoteResult)
async def remove_vote(data: VoteRequest, user: CurrentUser, db: DbSession) -> VoteResult:
    """Cofnięcie głosu: odejmuje zapisaną wagę (nie poniżej zera)."""
    return await service.remove_vote(db, user, data)
