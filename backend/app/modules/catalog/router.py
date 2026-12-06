"""Endpointy modułu `catalog` (patrz API.md).

Odczyt działa bez nagłówka `X-User`, zapis go wymaga. Każdy użytkownik może poprawiać każdy wpis.
"""

from typing import Annotated

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.core.pagination import Page, Paging
from app.core.trust import TrustRank
from app.modules.catalog import service
from app.modules.catalog.schemas import (
    CatalogCategoriesOut,
    ComponentCreate,
    ComponentDetail,
    ComponentOut,
    ComponentUpdate,
    DeviceComponentAdd,
    DeviceCreate,
    DeviceDetail,
    DeviceOut,
    DeviceUpdate,
    EanAdd,
    TradeNameAdd,
)

router = APIRouter(prefix="/api", tags=["catalog"])


@router.get("/catalog/categories", response_model=CatalogCategoriesOut)
async def catalog_categories(db: DbSession) -> CatalogCategoriesOut:
    """Dwupoziomowe grupy kategorii dla urządzeń i komponentów."""
    return await service.catalog_categories(db)


# --- komponenty ---


@router.get("/components", response_model=Page[ComponentOut])
async def list_components(
    db: DbSession,
    paging: Paging,
    q: Annotated[str | None, Query(description="Szukaj w oznaczeniu (part_number) i nazwie")] = None,
    category: Annotated[str | None, Query(description="Dokładna kategoria")] = None,
    group: Annotated[str | None, Query(description="Grupa kategorii poziomu ogólnego")] = None,
    trust_rank: Annotated[TrustRank | None, Query(description="Minimalna ranga zaufania")] = None,
) -> Page[ComponentOut]:
    """Lista komponentów z wyszukiwaniem i filtrami."""
    return await service.list_components(db, paging, q=q, category=category, group=group, min_rank=trust_rank)


@router.get("/components/categories", response_model=list[str])
async def component_categories(db: DbSession) -> list[str]:
    """Kategorie komponentów do filtra w katalogu (przed `/components/{id}`)."""
    return await service.component_categories(db)


@router.get("/components/{component_id}", response_model=ComponentDetail)
async def get_component(component_id: int, db: DbSession) -> ComponentDetail:
    """Szczegóły komponentu: dokumentacja, urządzenia, w których występuje, mediany cen."""
    return await service.component_detail(db, component_id)


@router.post("/components", response_model=ComponentDetail, status_code=status.HTTP_201_CREATED)
async def create_component(data: ComponentCreate, db: DbSession, user: CurrentUser) -> ComponentDetail:
    """Dodanie komponentu (punkty `component_added`, za link do dokumentacji `doc_added`)."""
    return await service.create_component(db, user, data)


@router.patch("/components/{component_id}", response_model=ComponentDetail)
async def update_component(
    component_id: int, data: ComponentUpdate, db: DbSession, user: CurrentUser
) -> ComponentDetail:
    """Poprawka wpisu (za nowy link do dokumentacji punkty `doc_added`)."""
    return await service.update_component(db, user, component_id, data)


# --- urządzenia ---


@router.get("/devices", response_model=Page[DeviceOut])
async def list_devices(
    db: DbSession,
    paging: Paging,
    q: Annotated[
        str | None, Query(description="Szukaj po producencie, modelu, nazwie handlowej albo kodzie EAN")
    ] = None,
    category: Annotated[str | None, Query(description="Dokładna kategoria")] = None,
    group: Annotated[str | None, Query(description="Grupa kategorii poziomu ogólnego")] = None,
) -> Page[DeviceOut]:
    """Lista urządzeń z wyszukiwaniem i filtrami kategorii."""
    return await service.list_devices(db, paging, q=q, category=category, group=group)


@router.get("/devices/categories", response_model=list[str])
async def device_categories(db: DbSession) -> list[str]:
    """Kategorie urządzeń do filtra w katalogu (przed `/devices/{id}`)."""
    return await service.device_categories(db)


@router.get("/devices/{device_id}", response_model=DeviceDetail)
async def get_device(device_id: int, db: DbSession) -> DeviceDetail:
    """Szczegóły urządzenia: nazwy handlowe, EAN, komponenty w środku, mediany cen."""
    return await service.device_detail(db, device_id)


@router.post("/devices", response_model=DeviceDetail, status_code=status.HTTP_201_CREATED)
async def create_device(data: DeviceCreate, db: DbSession, user: CurrentUser) -> DeviceDetail:
    """Dodanie urządzenia (punkty `device_added`, za link do dokumentacji `doc_added`)."""
    return await service.create_device(db, user, data)


@router.patch("/devices/{device_id}", response_model=DeviceDetail)
async def update_device(device_id: int, data: DeviceUpdate, db: DbSession, user: CurrentUser) -> DeviceDetail:
    """Poprawka wpisu (za nowy link do dokumentacji punkty `doc_added`)."""
    return await service.update_device(db, user, device_id, data)


@router.post("/devices/{device_id}/components", response_model=DeviceDetail, status_code=status.HTTP_201_CREATED)
async def add_device_component(
    device_id: int, data: DeviceComponentAdd, db: DbSession, user: CurrentUser
) -> DeviceDetail:
    """Dodanie komponentu do zawartości urządzenia."""
    return await service.add_device_component(db, device_id, data)


@router.delete("/devices/{device_id}/components", response_model=DeviceDetail)
async def remove_device_component(
    device_id: int,
    component_id: Annotated[int, Query(ge=1, description="Id komponentu do usunięcia z zawartości")],
    db: DbSession,
    user: CurrentUser,
) -> DeviceDetail:
    """Usunięcie (miękkie) komponentu z zawartości urządzenia."""
    return await service.remove_device_component(db, device_id, component_id)


@router.post("/devices/{device_id}/trade-names", response_model=DeviceDetail, status_code=status.HTTP_201_CREATED)
async def add_trade_name(device_id: int, data: TradeNameAdd, db: DbSession, user: CurrentUser) -> DeviceDetail:
    """Dodanie nazwy handlowej urządzenia."""
    return await service.add_trade_name(db, device_id, data)


@router.delete("/devices/{device_id}/trade-names", response_model=DeviceDetail)
async def remove_trade_name(
    device_id: int,
    trade_name: Annotated[str, Query(min_length=1, max_length=255, description="Nazwa handlowa do usunięcia")],
    db: DbSession,
    user: CurrentUser,
) -> DeviceDetail:
    """Usunięcie (miękkie) nazwy handlowej."""
    return await service.remove_trade_name(db, device_id, trade_name)


@router.post("/devices/{device_id}/eans", response_model=DeviceDetail, status_code=status.HTTP_201_CREATED)
async def add_ean(device_id: int, data: EanAdd, db: DbSession, user: CurrentUser) -> DeviceDetail:
    """Dodanie kodu EAN-13 urządzenia."""
    return await service.add_ean(db, device_id, data)


@router.delete("/devices/{device_id}/eans", response_model=DeviceDetail)
async def remove_ean(
    device_id: int,
    ean: Annotated[str, Query(pattern=r"^\d{13}$", description="Kod EAN-13 do usunięcia")],
    db: DbSession,
    user: CurrentUser,
) -> DeviceDetail:
    """Usunięcie (miękkie) kodu EAN."""
    return await service.remove_ean(db, device_id, ean)
