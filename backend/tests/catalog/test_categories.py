"""Testy jednostkowe taksonomii dwupoziomowej kategorii (`catalog.categories`) i endpointów."""

from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI

from app.core.deps import get_db
from app.core.pagination import Page
from app.modules.catalog import categories, router, service
from app.modules.catalog.schemas import CatalogCategoriesOut, CategoryGroupOut


def test_build_category_tree_devices_order_and_inne_fallback() -> None:
    raw = [
        "własna-kategoria",
        "Router",
        "laptop",
        "LAPTOP",
        "słuchawki",
        "lutownica",
        "konsola",
        "  narzędzie  ",
        "",
        None,
    ]
    tree = categories.build_category_tree("device", raw)
    assert [g.name for g in tree] == [
        "Komputery i peryferia",
        "Audio i muzyka",
        "Mobilne i sieciowe",
        "Warsztat i elektronika",
        "Rozrywka i RTV",
        "Inne",
    ]
    by_name = {g.name: g.categories for g in tree}
    assert by_name["Komputery i peryferia"] == ["laptop"]
    assert by_name["Mobilne i sieciowe"] == ["Router"]
    assert by_name["Inne"] == ["narzędzie", "własna-kategoria"]


def test_build_category_tree_components_omits_empty_groups() -> None:
    raw = ["rezystor", "kondensator", "mikrokontroler", "wyświetlacz"]
    tree = categories.build_category_tree("component", raw)
    assert [g.name for g in tree] == [
        "Układy cyfrowe i logika",
        "Elementy pasywne i elektromechanika",
        "Inne",
    ]
    assert tree[0].categories == ["mikrokontroler"]
    assert tree[1].categories == ["kondensator", "rezystor"]
    assert tree[2].categories == ["wyświetlacz"]


def test_categories_for_group_case_insensitive_and_inne() -> None:
    all_raw = ["Laptop", "router", "mysz", "narzędzie", "moduł-x", None, ""]
    assert categories.categories_for_group("device", "komputery i peryferia", all_raw) == ["Laptop", "mysz"]
    assert categories.categories_for_group("device", "Inne", all_raw) == ["narzędzie", "moduł-x"]
    assert categories.categories_for_group("device", "Nieistniejąca", all_raw) == []
    assert categories.categories_for_group("device", "", all_raw) == []


def test_group_for_category_handles_null_and_blank() -> None:
    assert categories.group_for_category("device", None) == "Inne"
    assert categories.group_for_category("device", "   ") == "Inne"
    assert categories.group_for_category("component", "DIODA") == "Półprzewodniki dyskretne"
    assert categories.group_for_category("component", "wzmacniacz") == "Audio i analog"
    assert categories.group_for_category("device", "wzmacniacz") == "Audio i muzyka"


async def test_catalog_categories_and_devices_routes_wire_params(monkeypatch: pytest.MonkeyPatch) -> None:
    app = FastAPI()
    app.include_router(router.router)
    app.dependency_overrides[get_db] = lambda: AsyncMock()

    expected_tree = CatalogCategoriesOut(
        devices=[CategoryGroupOut(name="Komputery i peryferia", categories=["laptop"])],
        components=[CategoryGroupOut(name="Układy cyfrowe i logika", categories=["mikrokontroler"])],
    )
    monkeypatch.setattr(service, "catalog_categories", AsyncMock(return_value=expected_tree))
    monkeypatch.setattr(service, "device_categories", AsyncMock(return_value=["laptop", "router"]))
    list_devices_mock = AsyncMock(return_value=Page(items=[], total=0, limit=50, offset=0))
    list_components_mock = AsyncMock(return_value=Page(items=[], total=0, limit=50, offset=0))
    monkeypatch.setattr(service, "list_devices", list_devices_mock)
    monkeypatch.setattr(service, "list_components", list_components_mock)

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        res_tree = await client.get("/api/catalog/categories")
        assert res_tree.status_code == 200
        assert res_tree.json() == expected_tree.model_dump()

        res_dev_cats = await client.get("/api/devices/categories")
        assert res_dev_cats.status_code == 200
        assert res_dev_cats.json() == ["laptop", "router"]

        res_devs = await client.get("/api/devices", params={"group": "Mobilne i sieciowe", "category": "router"})
        assert res_devs.status_code == 200
        assert list_devices_mock.await_args.kwargs == {
            "q": None,
            "category": "router",
            "group": "Mobilne i sieciowe",
        }

        res_comps = await client.get("/api/components", params={"group": "Inne", "category": "moduł"})
        assert res_comps.status_code == 200
        assert list_components_mock.await_args.kwargs == {
            "q": None,
            "category": "moduł",
            "group": "Inne",
            "min_rank": None,
        }
