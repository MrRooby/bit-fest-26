"""Endpointy modułu `inventory` (patrz API.md)."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.modules.inventory import service
from app.modules.inventory.schemas import (
    BuildableInstruction,
    FaultCreate,
    FaultOut,
    InventoryItemCreate,
    InventoryItemOut,
    InventoryItemUpdate,
)

router = APIRouter(prefix="/api", tags=["inventory"])


@router.get("/inventory", response_model=Page[InventoryItemOut])
async def my_inventory(
    db: DbSession,
    user: CurrentUser,
    paging: Paging,
    kind: Annotated[Literal["device", "component"] | None, Query(description="Rodzaj pozycji: device albo component")] = None,
    category: Annotated[str | None, Query(description="Dokładna kategoria")] = None,
    group: Annotated[str | None, Query(description="Grupa kategorii poziomu ogólnego")] = None,
    q: Annotated[str | None, Query(description="Szukaj w nazwie, modelu albo oznaczeniu")] = None,
) -> Page[InventoryItemOut]:
    """Mój zapas (także pozycje prywatne) z usterkami egzemplarzy."""
    return await service.list_my_inventory(db, user, paging, kind=kind, category=category, group=group, q=q)


@router.post("/inventory", response_model=InventoryItemOut, status_code=status.HTTP_201_CREATED)
async def add_item(db: DbSession, user: CurrentUser, data: InventoryItemCreate) -> InventoryItemOut:
    """Dodanie komponentu albo urządzenia do zapasu (dokładnie jedno z `component_id` / `device_id`)."""
    return await service.create_item(db, user, data)


@router.get("/inventory/buildable", response_model=Page[BuildableInstruction])
async def buildable(db: DbSession, user: CurrentUser, paging: Paging) -> Page[BuildableInstruction]:
    """Instrukcje posortowane po udziale komponentów, które mam (luzem i w urządzeniach)."""
    return await service.buildable(db, user, paging)


@router.patch("/inventory/{item_id}", response_model=InventoryItemOut)
async def update_item(
    item_id: int, db: DbSession, user: CurrentUser, data: InventoryItemUpdate
) -> InventoryItemOut:
    """Zmiana ilości i widoczności pozycji (tylko właściciel)."""
    return await service.update_item(db, user, item_id, data)


@router.delete("/inventory/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(item_id: int, db: DbSession, user: CurrentUser) -> Response:
    """Usunięcie pozycji z zapasu (tylko właściciel)."""
    await service.delete_item(db, user, item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/inventory/{item_id}/faults", response_model=FaultOut, status_code=status.HTTP_201_CREATED
)
async def add_fault(item_id: int, db: DbSession, user: CurrentUser, data: FaultCreate) -> FaultOut:
    """Usterka mojego egzemplarza, opcjonalnie ze wskazaniem uszkodzonego komponentu."""
    return await service.add_fault(db, user, item_id, data)


@router.delete("/faults/{fault_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_fault(fault_id: int, db: DbSession, user: CurrentUser) -> Response:
    """Usunięcie usterki z zapasu albo z ogłoszenia (tylko właściciel egzemplarza)."""
    await service.delete_fault(db, user, fault_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/users/{username}/inventory", response_model=Page[InventoryItemOut])
async def user_inventory(username: str, db: DbSession, paging: Paging) -> Page[InventoryItemOut]:
    """Publiczny zapas innej osoby (bez pozycji prywatnych)."""
    return await service.list_public_inventory(db, username, paging)
