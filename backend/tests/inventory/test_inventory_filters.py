"""Testy jednostkowe filtrów `GET /api/inventory` (`kind`, `category`, `group`, `q`)."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI

from app.core.deps import get_current_user, get_db
from app.core.pagination import Page
from app.modules.inventory import router, service


async def test_inventory_route_forwards_optional_filters(monkeypatch: pytest.MonkeyPatch) -> None:
    app = FastAPI()
    app.include_router(router.router)
    app.dependency_overrides[get_db] = lambda: AsyncMock()
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=1, username="mrrooby")

    list_mock = AsyncMock(return_value=Page(items=[], total=0, limit=50, offset=0))
    monkeypatch.setattr(service, "list_my_inventory", list_mock)

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        # Bez parametrów — 100% wstecznie kompatybilne.
        res_plain = await client.get("/api/inventory")
        assert res_plain.status_code == 200
        assert list_mock.await_args.kwargs == {
            "kind": None,
            "category": None,
            "group": None,
            "q": None,
        }

        # Z pełnym zestawem filtrów.
        res_filtered = await client.get(
            "/api/inventory",
            params={"kind": "device", "group": "Audio i muzyka", "category": "syntezator", "q": "korg"},
        )
        assert res_filtered.status_code == 200
        assert list_mock.await_args.kwargs == {
            "kind": "device",
            "category": "syntezator",
            "group": "Audio i muzyka",
            "q": "korg",
        }

        # Nieprawidłowa wartość kind zwraca 422.
        res_bad = await client.get("/api/inventory", params={"kind": "invalid"})
        assert res_bad.status_code == 422
