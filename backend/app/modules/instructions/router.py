"""Endpointy modułu `instructions` (patrz API.md)."""

from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.modules.instructions import service
from app.modules.instructions.schemas import (
    InstructionCreate,
    InstructionOut,
    InstructionSummary,
    InstructionUpdate,
    MissingOut,
)

router = APIRouter(prefix="/api", tags=["instructions"])


@router.get("/instructions", response_model=Page[InstructionSummary])
async def list_instructions(
    db: DbSession,
    paging: Paging,
    q: Annotated[str | None, Query(description="Szukaj w tytule.")] = None,
    component_id: Annotated[int | None, Query(description="Tylko instrukcje wymagające komponentu.")] = None,
) -> Page[InstructionSummary]:
    """Lista instrukcji z filtrem po komponencie."""
    return await service.list_instructions(db, paging, q, component_id)


@router.get("/instructions/{instruction_id}", response_model=InstructionOut)
async def get_instruction(instruction_id: int, db: DbSession) -> InstructionOut:
    """Treść (Markdown), wymagane komponenty i zdjęcia."""
    return await service.get_instruction(db, instruction_id)


@router.post("/instructions", response_model=InstructionOut, status_code=status.HTTP_201_CREATED)
async def create_instruction(db: DbSession, user: CurrentUser, data: InstructionCreate) -> InstructionOut:
    """Dodanie instrukcji z wymaganymi komponentami (punkty `instruction_added`)."""
    return await service.create_instruction(db, user, data)


@router.patch("/instructions/{instruction_id}", response_model=InstructionOut)
async def update_instruction(
    instruction_id: int, db: DbSession, user: CurrentUser, data: InstructionUpdate
) -> InstructionOut:
    """Edycja przez autora; `components` zastępuje całą listę wymaganych komponentów."""
    return await service.update_instruction(db, user, instruction_id, data)


@router.delete("/instructions/{instruction_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_instruction(instruction_id: int, db: DbSession, user: CurrentUser) -> Response:
    """Miękkie usunięcie przez autora."""
    await service.delete_instruction(db, user, instruction_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/instructions/{instruction_id}/missing", response_model=MissingOut)
async def missing(instruction_id: int, db: DbSession, user: CurrentUser) -> MissingOut:
    """Czego mi brakuje do instrukcji (zapas luzem + w urządzeniach) i kto może to mieć."""
    return await service.missing_for_user(db, user, instruction_id)
