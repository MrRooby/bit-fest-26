"""Testy integracyjne modułu `catalog` na MariaDB z danymi startowymi."""

from decimal import Decimal

from sqlalchemy import func, select

from app.core.models import (
    Component,
    Device,
    DeviceComponent,
    DeviceTradeName,
    Listing,
    PointEvent,
    PriceStat,
    User,
)

ME = {"X-User": "mrrooby"}


async def _fresh(db_session) -> None:
    """Kończy transakcję sesji testowej, żeby widziała zmiany zapisane przez API."""
    await db_session.rollback()
    db_session.expire_all()


async def _points(db_session, username: str = "mrrooby") -> int:
    await _fresh(db_session)
    return await db_session.scalar(select(User.points).where(User.username == username))


async def _events(db_session, action: str, ref_id: int) -> int:
    await _fresh(db_session)
    return await db_session.scalar(
        select(func.count()).select_from(PointEvent).where(PointEvent.action == action, PointEvent.ref_id == ref_id)
    )


async def _seed_device_with_component(db_session) -> tuple[int, int]:
    row = (await db_session.execute(
        select(DeviceComponent.device_id, DeviceComponent.component_id).limit(1)
    )).one()
    return row.device_id, row.component_id


# --- komponenty: odczyt ---


async def test_list_components_paging(api_client) -> None:
    response = await api_client.get("/api/components", params={"limit": 10, "offset": 5})
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 217
    assert body["limit"] == 10 and body["offset"] == 5
    assert len(body["items"]) == 10
    item = body["items"][0]
    assert {"trust_points", "trust_rank", "part_number", "name"} <= set(item)
    assert item["trust_rank"] == "new"


async def test_list_components_search_and_category(api_client, db_session) -> None:
    sample = await db_session.scalar(select(Component).where(Component.category.is_not(None)).limit(1))
    response = await api_client.get("/api/components", params={"q": sample.part_number.lower()})
    ids = [item["id"] for item in response.json()["items"]]
    assert sample.id in ids

    response = await api_client.get("/api/components", params={"category": sample.category, "limit": 200})
    body = response.json()
    assert body["total"] >= 1
    assert all(item["category"] == sample.category for item in body["items"])

    response = await api_client.get("/api/components", params={"q": "%%nie-ma-takiego%%"})
    assert response.json()["total"] == 0


async def test_list_components_trust_rank_is_minimum(api_client, db_session) -> None:
    first, second = (await db_session.scalars(select(Component).order_by(Component.id).limit(2))).all()
    first.trust_points = 60
    second.trust_points = 150
    await db_session.commit()

    response = await api_client.get("/api/components", params={"trust_rank": "trusted"})
    body = response.json()
    assert {item["id"] for item in body["items"]} >= {first.id, second.id}
    assert all(item["trust_points"] >= 50 for item in body["items"])
    ranks = {item["id"]: item["trust_rank"] for item in body["items"]}
    assert ranks[first.id] == "trusted" and ranks[second.id] == "verified"

    response = await api_client.get("/api/components", params={"trust_rank": "verified"})
    assert second.id in {item["id"] for item in response.json()["items"]}
    assert first.id not in {item["id"] for item in response.json()["items"]}

    response = await api_client.get("/api/components", params={"trust_rank": "bogus"})
    assert response.status_code == 422


async def test_component_detail(api_client, db_session) -> None:
    device_id, component_id = await _seed_device_with_component(db_session)
    component = await db_session.get(Component, component_id)
    component.manufacturer_doc_url = "https://producent.example/ds.pdf"
    component.alldatasheet_url = "https://alldatasheet.example/ds.pdf"
    db_session.add(PriceStat(item_type="component", item_id=component_id, period="month",
                             median_price=Decimal("12.50"), sales_count=3))
    await db_session.commit()

    response = await api_client.get(f"/api/components/{component_id}")
    assert response.status_code == 200
    body = response.json()
    assert [doc["source"] for doc in body["docs"]] == ["manufacturer", "alldatasheet"]
    assert body["docs"][0]["url"] == "https://producent.example/ds.pdf"
    assert device_id in [device["id"] for device in body["devices"]]
    assert all("quantity" in device and "trust_rank" in device for device in body["devices"])
    month = [price for price in body["prices"] if price["period"] == "month"]
    assert month and Decimal(month[0]["median_price"]) == Decimal("12.50")
    assert "trust_rank" in body


async def test_component_404_and_soft_deleted(api_client, db_session) -> None:
    assert (await api_client.get("/api/components/999999")).status_code == 404

    component = await db_session.scalar(select(Component).order_by(Component.id.desc()).limit(1))
    component.deleted_at = func.now()
    await db_session.commit()
    assert (await api_client.get(f"/api/components/{component.id}")).status_code == 404
    listed = await api_client.get("/api/components", params={"limit": 200, "offset": 0})
    assert listed.json()["total"] == 216
    patched = await api_client.patch(f"/api/components/{component.id}", json={"name": "x"}, headers=ME)
    assert patched.status_code == 404


# --- komponenty: zapis ---


async def test_create_component_requires_user(api_client) -> None:
    response = await api_client.post("/api/components", json={"part_number": "X1", "name": "Iks"})
    assert response.status_code == 401
    response = await api_client.post(
        "/api/components", json={"part_number": "X1", "name": "Iks"}, headers={"X-User": "nikt_taki"}
    )
    assert response.status_code == 404


async def test_create_component_awards_points(api_client, db_session) -> None:
    before = await _points(db_session)
    response = await api_client.post(
        "/api/components", json={"part_number": "TST001", "name": "Testowy układ", "category": "IC"}, headers=ME
    )
    assert response.status_code == 201
    body = response.json()
    assert body["trust_points"] == 0 and body["trust_rank"] == "new"
    assert body["docs"] == []
    assert await _points(db_session) == before + 5
    assert await _events(db_session, "component_added", body["id"]) == 1
    assert await _events(db_session, "doc_added", body["id"]) == 0


async def test_create_component_with_doc_awards_doc_points(api_client, db_session) -> None:
    before = await _points(db_session)
    response = await api_client.post(
        "/api/components",
        json={"part_number": "TST002", "name": "Z dokumentacją", "alldatasheet_url": "https://alldatasheet.example/x"},
        headers=ME,
    )
    assert response.status_code == 201
    body = response.json()
    assert body["docs"] == [{"source": "alldatasheet", "url": "https://alldatasheet.example/x"}]
    assert await _points(db_session) == before + 5 + 3


async def test_create_component_validation(api_client) -> None:
    bad = [
        {"name": "bez oznaczenia"},
        {"part_number": "  ", "name": "puste"},
        {"part_number": "A", "name": "B", "manufacturer_doc_url": "ftp://zly"},
    ]
    for payload in bad:
        response = await api_client.post("/api/components", json=payload, headers=ME)
        assert response.status_code == 422, payload


async def test_patch_component_wiki_style_and_doc_points(api_client, db_session) -> None:
    created = (await api_client.post(
        "/api/components", json={"part_number": "TST003", "name": "Do poprawki"}, headers=ME
    )).json()
    harry_before = await _points(db_session, "harry")

    response = await api_client.patch(
        f"/api/components/{created['id']}",
        json={"name": "Poprawione", "manufacturer_doc_url": "https://producent.example/tst003.pdf"},
        headers={"X-User": "harry"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Poprawione" and body["part_number"] == "TST003"
    assert body["docs"][0]["source"] == "manufacturer"
    assert await _points(db_session, "harry") == harry_before + 3

    # Zmiana istniejącego linku nie daje punktów ponownie.
    response = await api_client.patch(
        f"/api/components/{created['id']}",
        json={"manufacturer_doc_url": "https://producent.example/inny.pdf"},
        headers={"X-User": "harry"},
    )
    assert response.status_code == 200
    assert await _points(db_session, "harry") == harry_before + 3

    response = await api_client.patch(f"/api/components/{created['id']}", json={"name": None}, headers=ME)
    assert response.status_code == 422
    response = await api_client.patch(f"/api/components/{created['id']}", json={"name": "x"})
    assert response.status_code == 401


# --- urządzenia ---


async def test_list_devices_and_search(api_client, db_session) -> None:
    response = await api_client.get("/api/devices", params={"limit": 5})
    body = response.json()
    assert response.status_code == 200
    assert body["total"] == 50 and len(body["items"]) == 5
    assert "trust_rank" in body["items"][0]

    device = await db_session.scalar(select(Device).order_by(Device.id).limit(1))
    by_model = await api_client.get("/api/devices", params={"q": device.model})
    assert device.id in [item["id"] for item in by_model.json()["items"]]
    by_manufacturer = await api_client.get("/api/devices", params={"q": device.manufacturer, "limit": 200})
    assert device.id in [item["id"] for item in by_manufacturer.json()["items"]]

    trade = await db_session.scalar(select(DeviceTradeName).limit(1))
    by_trade = await api_client.get("/api/devices", params={"q": trade.trade_name})
    assert trade.device_id in [item["id"] for item in by_trade.json()["items"]]


async def test_device_crud_and_points(api_client, db_session) -> None:
    before = await _points(db_session)
    response = await api_client.post(
        "/api/devices", json={"manufacturer": "TestCorp", "model": "TC-100", "category": "wzmacniacz"}, headers=ME
    )
    assert response.status_code == 201
    device = response.json()
    assert device["trade_names"] == [] and device["eans"] == [] and device["components"] == []
    assert device["trust_rank"] == "new"
    assert await _points(db_session) == before + 15
    assert await _events(db_session, "device_added", device["id"]) == 1

    duplicate = await api_client.post(
        "/api/devices", json={"manufacturer": "TestCorp", "model": "TC-100"}, headers=ME
    )
    assert duplicate.status_code == 409

    other = (await api_client.post(
        "/api/devices", json={"manufacturer": "TestCorp", "model": "TC-200"}, headers=ME
    )).json()
    clash = await api_client.patch(f"/api/devices/{other['id']}", json={"model": "TC-100"}, headers=ME)
    assert clash.status_code == 409

    before = await _points(db_session)
    patched = await api_client.patch(
        f"/api/devices/{device['id']}",
        json={"description": "Opis", "manufacturer_doc_url": "https://testcorp.example/tc100.pdf"},
        headers={"X-User": "harry"},
    )
    assert patched.status_code == 200
    assert patched.json()["description"] == "Opis"
    assert patched.json()["docs"] == [{"source": "manufacturer", "url": "https://testcorp.example/tc100.pdf"}]
    assert await _events(db_session, "doc_added", device["id"]) == 1

    found = await api_client.get(f"/api/devices/{device['id']}")
    assert found.status_code == 200 and found.json()["model"] == "TC-100"

    assert (await api_client.post("/api/devices", json={"manufacturer": "A", "model": "B"})).status_code == 401
    assert (await api_client.get("/api/devices/999999")).status_code == 404
    assert (await api_client.patch("/api/devices/999999", json={"model": "X"}, headers=ME)).status_code == 404


async def test_device_detail_prices(api_client, db_session) -> None:
    device = await db_session.scalar(select(Device).order_by(Device.id.desc()).limit(1))
    for period, price in (("all", "100.00"), ("week", "80.00")):
        db_session.add(PriceStat(item_type="device", item_id=device.id, period=period,
                                 median_price=Decimal(price), sales_count=1))
    await db_session.commit()
    body = (await api_client.get(f"/api/devices/{device.id}")).json()
    assert [price["period"] for price in body["prices"]] == ["week", "all"]


async def test_device_components_trade_names_eans(api_client, db_session) -> None:
    device = (await api_client.post(
        "/api/devices", json={"manufacturer": "TestCorp", "model": "TC-300"}, headers=ME
    )).json()
    device_id = device["id"]
    component_id = await db_session.scalar(select(Component.id).where(Component.deleted_at.is_(None)).limit(1))

    # Zawartość urządzenia.
    url = f"/api/devices/{device_id}/components"
    assert (await api_client.post(url, json={"component_id": component_id, "quantity": 4})).status_code == 401
    response = await api_client.post(url, json={"component_id": component_id, "quantity": 4}, headers=ME)
    assert response.status_code == 201
    assert response.json()["components"][0]["id"] == component_id
    assert response.json()["components"][0]["quantity"] == 4
    assert (await api_client.post(url, json={"component_id": component_id}, headers=ME)).status_code == 409
    assert (await api_client.post(url, json={"component_id": 999999}, headers=ME)).status_code == 404
    assert (await api_client.post(url, json={"component_id": component_id, "quantity": 0}, headers=ME)).status_code == 422

    detail = (await api_client.get(f"/api/components/{component_id}")).json()
    assert device_id in [d["id"] for d in detail["devices"]]

    response = await api_client.delete(url, params={"component_id": component_id}, headers=ME)
    assert response.status_code == 200 and response.json()["components"] == []
    assert (await api_client.delete(url, params={"component_id": component_id}, headers=ME)).status_code == 404
    await _fresh(db_session)
    link = await db_session.get(DeviceComponent, (device_id, component_id))
    assert link is not None and link.deleted_at is not None

    # Ponowne dodanie przywraca miękko usunięty wiersz.
    response = await api_client.post(url, json={"component_id": component_id, "quantity": 2}, headers=ME)
    assert response.status_code == 201 and response.json()["components"][0]["quantity"] == 2

    # Nazwy handlowe.
    url = f"/api/devices/{device_id}/trade-names"
    response = await api_client.post(url, json={"trade_name": "Super Wzmacniacz"}, headers=ME)
    assert response.status_code == 201
    assert [t["trade_name"] for t in response.json()["trade_names"]] == ["Super Wzmacniacz"]
    assert (await api_client.post(url, json={"trade_name": "Super Wzmacniacz"}, headers=ME)).status_code == 409
    found = await api_client.get("/api/devices", params={"q": "Super Wzmac"})
    assert [item["id"] for item in found.json()["items"]] == [device_id]
    response = await api_client.delete(url, params={"trade_name": "Super Wzmacniacz"}, headers=ME)
    assert response.status_code == 200 and response.json()["trade_names"] == []
    assert (await api_client.get("/api/devices", params={"q": "Super Wzmac"})).json()["total"] == 0
    assert (await api_client.delete(url, params={"trade_name": "Super Wzmacniacz"}, headers=ME)).status_code == 404
    assert (await api_client.post(url, json={"trade_name": "Super Wzmacniacz"}, headers=ME)).status_code == 201

    # Kody EAN.
    url = f"/api/devices/{device_id}/eans"
    assert (await api_client.post(url, json={"ean": "123"}, headers=ME)).status_code == 422
    response = await api_client.post(url, json={"ean": "5901234123457"}, headers=ME)
    assert response.status_code == 201
    assert [e["ean"] for e in response.json()["eans"]] == ["5901234123457"]
    assert (await api_client.post(url, json={"ean": "5901234123457"}, headers=ME)).status_code == 409
    found = await api_client.get("/api/devices", params={"q": "5901234123457"})
    assert [item["id"] for item in found.json()["items"]] == [device_id]
    response = await api_client.delete(url, params={"ean": "5901234123457"}, headers=ME)
    assert response.status_code == 200 and response.json()["eans"] == []
    assert (await api_client.delete(url, params={"ean": "5901234123457"}, headers=ME)).status_code == 404
    assert (await api_client.delete(url, params={"ean": "5901234123457"})).status_code == 401

    # Nieistniejące urządzenie.
    assert (await api_client.post("/api/devices/999999/eans", json={"ean": "5901234123457"}, headers=ME)).status_code == 404


async def test_component_categories(api_client) -> None:
    response = await api_client.get("/api/components/categories")
    assert response.status_code == 200, response.text
    categories = response.json()
    # Kolejność według kolacji bazy (bez rozróżniania wielkości liter), więc bez porównania z sorted().
    assert len(categories) == len({c.casefold() for c in categories})
    assert "mikrokontroler" in categories
    assert "" not in categories and None not in categories


async def test_catalog_categories_tree_and_group_filters(api_client) -> None:
    dev_cats = await api_client.get("/api/devices/categories")
    assert dev_cats.status_code == 200
    assert "laptop" in dev_cats.json()

    tree_resp = await api_client.get("/api/catalog/categories")
    assert tree_resp.status_code == 200
    tree = tree_resp.json()
    assert {"devices", "components"} <= set(tree)
    dev_groups = {g["name"]: g["categories"] for g in tree["devices"]}
    comp_groups = {g["name"]: g["categories"] for g in tree["components"]}
    assert "laptop" in dev_groups["Komputery i peryferia"]
    assert "mikrokontroler" in comp_groups["Układy cyfrowe i logika"]
    assert "Inne" in dev_groups and "Inne" in comp_groups

    by_dev_group = await api_client.get("/api/devices", params={"group": "Komputery i peryferia", "limit": 200})
    assert by_dev_group.status_code == 200
    assert by_dev_group.json()["total"] >= 1
    assert all(item["category"] in dev_groups["Komputery i peryferia"] for item in by_dev_group.json()["items"])

    by_dev_cat = await api_client.get("/api/devices", params={"category": "router", "limit": 200})
    assert by_dev_cat.status_code == 200
    assert all(item["category"] == "router" for item in by_dev_cat.json()["items"])

    by_comp_group = await api_client.get("/api/components", params={"group": "Układy cyfrowe i logika", "limit": 200})
    assert by_comp_group.status_code == 200
    assert by_comp_group.json()["total"] >= 1
    assert all(item["category"] in comp_groups["Układy cyfrowe i logika"] for item in by_comp_group.json()["items"])


async def test_catalog_prices_from_stats_and_active_listings(api_client, db_session) -> None:
    stat_comp = (await api_client.post(
        "/api/components", json={"part_number": "PRICE-STAT-1", "name": "Stat Part"}, headers=ME
    )).json()
    sell_comp = (await api_client.post(
        "/api/components", json={"part_number": "PRICE-SELL-1", "name": "Sell Part"}, headers=ME
    )).json()
    give_comp = (await api_client.post(
        "/api/components", json={"part_number": "PRICE-GIVE-1", "name": "Give Part"}, headers=ME
    )).json()
    trade_comp = (await api_client.post(
        "/api/components", json={"part_number": "PRICE-TRADE-1", "name": "Trade Part"}, headers=ME
    )).json()
    seek_comp = (await api_client.post(
        "/api/components", json={"part_number": "PRICE-SEEK-1", "name": "Seek Part"}, headers=ME
    )).json()
    plain_dev = (await api_client.post(
        "/api/devices", json={"manufacturer": "PriceCorp", "model": "PD-1"}, headers=ME
    )).json()
    sell_dev = (await api_client.post(
        "/api/devices", json={"manufacturer": "PriceCorp", "model": "PD-2"}, headers=ME
    )).json()

    user_id = await db_session.scalar(select(User.id).where(User.username == "mrrooby"))
    db_session.add(PriceStat(item_type="component", item_id=stat_comp["id"], period="month",
                             median_price=Decimal("42.50"), sales_count=2))
    db_session.add(Listing(user_id=user_id, type="sell", title="Sprzedam część",
                           component_id=sell_comp["id"], price=Decimal("19.00"), is_active=True))
    db_session.add(Listing(user_id=user_id, type="sell", title="Sprzedam część 2",
                           component_id=sell_comp["id"], price=Decimal("23.00"), is_active=True))
    db_session.add(Listing(user_id=user_id, type="give", title="Oddam część",
                           component_id=give_comp["id"], price=None, is_active=True))
    db_session.add(Listing(user_id=user_id, type="trade", title="Wymienię część",
                           component_id=trade_comp["id"], price=None, is_active=True))
    db_session.add(Listing(user_id=user_id, type="seek", title="Szukam części do wymiany",
                           component_id=trade_comp["id"], price=None, is_active=True))
    db_session.add(Listing(user_id=user_id, type="seek", title="Szukam części",
                           component_id=seek_comp["id"], price=None, is_active=True))
    db_session.add(Listing(user_id=user_id, type="sell", title="Sprzedam urządzenie",
                           device_id=sell_dev["id"], price=Decimal("150.00"), is_active=True))
    await db_session.commit()

    comps_res = await api_client.get("/api/components", params={"q": "PRICE-", "limit": 20})
    assert comps_res.status_code == 200
    by_id = {item["id"]: item for item in comps_res.json()["items"]}

    assert Decimal(str(by_id[stat_comp["id"]]["median_price"])) == Decimal("42.50")
    assert by_id[stat_comp["id"]]["has_free_listing"] is False
    assert by_id[stat_comp["id"]]["active_listing_type"] is None

    assert Decimal(str(by_id[sell_comp["id"]]["median_price"])) == Decimal("21.00")
    assert by_id[sell_comp["id"]]["has_free_listing"] is False
    assert by_id[sell_comp["id"]]["active_listing_type"] == "sell"

    assert by_id[give_comp["id"]]["median_price"] is None
    assert by_id[give_comp["id"]]["has_free_listing"] is True
    assert by_id[give_comp["id"]]["active_listing_type"] == "give"

    assert by_id[trade_comp["id"]]["median_price"] is None
    assert by_id[trade_comp["id"]]["has_free_listing"] is False
    assert by_id[trade_comp["id"]]["active_listing_type"] == "trade"

    assert by_id[seek_comp["id"]]["median_price"] is None
    assert by_id[seek_comp["id"]]["has_free_listing"] is False
    assert by_id[seek_comp["id"]]["active_listing_type"] == "seek"

    devs_res = await api_client.get("/api/devices", params={"q": "PriceCorp", "limit": 20})
    assert devs_res.status_code == 200
    dev_by_id = {item["id"]: item for item in devs_res.json()["items"]}
    assert dev_by_id[plain_dev["id"]]["median_price"] is None
    assert dev_by_id[plain_dev["id"]]["has_free_listing"] is False
    assert dev_by_id[plain_dev["id"]]["active_listing_type"] is None
    assert Decimal(str(dev_by_id[sell_dev["id"]]["median_price"])) == Decimal("150.00")
    assert dev_by_id[sell_dev["id"]]["has_free_listing"] is False
    assert dev_by_id[sell_dev["id"]]["active_listing_type"] == "sell"

    give_detail = (await api_client.get(f"/api/components/{give_comp['id']}")).json()
    assert give_detail["has_free_listing"] is True
    assert give_detail["median_price"] is None
    assert give_detail["active_listing_type"] == "give"

    trade_detail = (await api_client.get(f"/api/components/{trade_comp['id']}")).json()
    assert trade_detail["active_listing_type"] == "trade"

    seek_detail = (await api_client.get(f"/api/components/{seek_comp['id']}")).json()
    assert seek_detail["active_listing_type"] == "seek"

    plain_detail = (await api_client.get(f"/api/devices/{plain_dev['id']}")).json()
    assert plain_detail["active_listing_type"] is None

    sell_detail = (await api_client.get(f"/api/devices/{sell_dev['id']}")).json()
    assert Decimal(str(sell_detail["median_price"])) == Decimal("150.00")
    assert sell_detail["active_listing_type"] == "sell"
