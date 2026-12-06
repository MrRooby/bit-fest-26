"""Testy API modułu `listings` na prawdziwej MariaDB (dane startowe: 13 ogłoszeń, 6 sprzedanych)."""

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import Component, Listing, PointEvent, User

MRROOBY = {"X-User": "mrrooby"}
HARRY = {"X-User": "harry"}


async def _points(db: AsyncSession, username: str) -> int:
    await db.rollback()  # nowa transakcja: widać zmiany zatwierdzone przez API
    return (await db.scalar(select(User.points).where(User.username == username))) or 0


async def _create(client: httpx.AsyncClient, headers: dict, **body) -> dict:
    payload = {"type": "give", "title": "Testowe ogłoszenie", **body}
    response = await client.post("/api/listings", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def test_list_all_seed_listings(api_client: httpx.AsyncClient) -> None:
    response = await api_client.get("/api/listings", params={"limit": 200})
    assert response.status_code == 200
    body = response.json()
    assert body["total"] >= 13
    first = body["items"][0]
    assert {"trust_points", "trust_rank", "seller"} <= first.keys()
    assert first["trust_rank"] == "new"


async def test_list_filters(api_client: httpx.AsyncClient) -> None:
    sold = await api_client.get("/api/listings", params={"type": "sell", "active": "false"})
    items = sold.json()["items"]
    assert items and all(i["type"] == "sell" and not i["is_active"] for i in items)

    seek = await api_client.get("/api/listings", params={"type": "seek", "active": "true"})
    assert seek.json()["total"] == 2

    # Ranga minimalna: żadne ogłoszenie startowe nie ma 10 punktów zaufania.
    confirmed = await api_client.get("/api/listings", params={"trust_rank": "confirmed"})
    assert all(i["trust_points"] >= 10 for i in confirmed.json()["items"])

    bad = await api_client.get("/api/listings", params={"type": "rent"})
    assert bad.status_code == 422


async def test_list_filter_by_component(api_client: httpx.AsyncClient, db_session: AsyncSession) -> None:
    rp2040 = await db_session.scalar(select(Component.id).where(Component.part_number == "RP2040"))
    response = await api_client.get("/api/listings", params={"component_id": rp2040})
    body = response.json()
    assert body["total"] == 3
    assert all(i["component_id"] == rp2040 for i in body["items"])


async def test_paging(api_client: httpx.AsyncClient) -> None:
    response = await api_client.get("/api/listings", params={"limit": 2, "offset": 1})
    body = response.json()
    assert len(body["items"]) == 2
    assert body["limit"] == 2 and body["offset"] == 1


async def test_map_bbox(api_client: httpx.AsyncClient) -> None:
    # Kraków: oddam routery (aktywne) i ESP32 (sprzedane, nie powinno być na mapie).
    krakow = {"min_lat": 50.0, "max_lat": 50.1, "min_lng": 19.9, "max_lng": 20.0}
    response = await api_client.get("/api/listings/map", params=krakow)
    assert response.status_code == 200
    items = response.json()["items"]
    titles = {i["title"] for i in items}
    assert "Oddam routery TP-Link" in titles
    assert "ESP32 z demontażu" not in titles
    for item in items:
        assert item["is_active"]
        assert 50.0 <= item["latitude"] <= 50.1
        assert 19.9 <= item["longitude"] <= 20.0

    # Ogłoszenie bez lokalizacji nie trafia na mapę nawet przy obszarze całego świata.
    created = await _create(api_client, MRROOBY, title="Bez lokalizacji")
    world = {"min_lat": -90, "max_lat": 90, "min_lng": -180, "max_lng": 180, "limit": 200}
    world_ids = {i["id"] for i in (await api_client.get("/api/listings/map", params=world)).json()["items"]}
    assert created["id"] not in world_ids

    empty = await api_client.get(
        "/api/listings/map", params={"min_lat": 0, "max_lat": 1, "min_lng": 0, "max_lng": 1}
    )
    assert empty.json()["items"] == []


async def test_map_validation(api_client: httpx.AsyncClient) -> None:
    missing = await api_client.get("/api/listings/map", params={"min_lat": 50})
    assert missing.status_code == 422
    inverted = await api_client.get(
        "/api/listings/map", params={"min_lat": 51, "max_lat": 50, "min_lng": 19, "max_lng": 20}
    )
    assert inverted.status_code == 422


async def test_nearby_counts_and_nearest(api_client: httpx.AsyncClient) -> None:
    krakow = {"lat": 50.06465, "lng": 19.94498}
    near = await _create(api_client, MRROOBY, title="Blisko", type="give", latitude="50.07", longitude="19.95")
    await _create(api_client, MRROOBY, title="Szukam blisko", type="seek", latitude="50.1", longitude="19.9")
    far = await _create(api_client, MRROOBY, title="Daleko", type="give", latitude="54.35", longitude="18.65")

    body = (await api_client.get("/api/listings/nearby", params={**krakow, "radius_km": 25, "limit": 50})).json()
    ids = [i["id"] for i in body["nearest"]]
    assert near["id"] in ids and far["id"] not in ids
    assert body["total"] == len(ids) == sum(body["counts"].values())
    assert body["counts"]["seek"] >= 1
    distances = [i["distance_km"] for i in body["nearest"]]
    assert distances == sorted(distances) and all(d <= 25 for d in distances)

    wide = (await api_client.get("/api/listings/nearby", params={**krakow, "radius_km": 600, "limit": 2})).json()
    assert len(wide["nearest"]) == 2 and wide["total"] > 2

    item = (await api_client.get("/api/listings/nearby", params={**krakow, "radius_km": 600, "device_id": 19})).json()
    assert all(i["device_id"] == 19 for i in item["nearest"]) and item["total"] >= 1


async def test_nearby_validation(api_client: httpx.AsyncClient) -> None:
    assert (await api_client.get("/api/listings/nearby", params={"lat": 50})).status_code == 422
    bad = {"lat": 50, "lng": 19, "radius_km": 0}
    assert (await api_client.get("/api/listings/nearby", params=bad)).status_code == 422


async def test_detail_with_faults_item_and_medians(api_client: httpx.AsyncClient, db_session: AsyncSession) -> None:
    fairphone = await db_session.scalar(select(Listing.id).where(Listing.title.like("Fairphone 4%")))
    response = await api_client.get(f"/api/listings/{fairphone}")
    assert response.status_code == 200
    body = response.json()
    assert body["seller"] == {"username": "samara_morgaan", "level": body["seller"]["level"]}
    assert body["seller"]["level"] >= 1
    assert len(body["faults"]) == 1
    assert body["item"]["item_type"] == "device"
    assert "Fairphone" in body["item"]["name"]
    assert body["images"] == []

    # Sprzedany ESP32: mediana z price_stats (dane startowe), kupujący widoczny.
    esp = await db_session.scalar(select(Listing.id).where(Listing.title == "ESP32 z demontażu"))
    body = (await api_client.get(f"/api/listings/{esp}")).json()
    assert body["buyer_username"] == "harry"
    assert body["sold_price"] == 14.0
    assert body["medians"]["all"]["median_price"] == 14.0

    assert (await api_client.get("/api/listings/999999")).status_code == 404


async def test_create_requires_user(api_client: httpx.AsyncClient) -> None:
    response = await api_client.post("/api/listings", json={"type": "give", "title": "x"})
    assert response.status_code == 401
    unknown = await api_client.post(
        "/api/listings", json={"type": "give", "title": "x"}, headers={"X-User": "nikt_taki"}
    )
    assert unknown.status_code == 404


async def test_create_awards_points(api_client: httpx.AsyncClient, db_session: AsyncSession) -> None:
    before = await _points(db_session, "mrrooby")
    rp2040 = await db_session.scalar(select(Component.id).where(Component.part_number == "RP2040"))
    body = await _create(
        api_client, MRROOBY, type="sell", title="RP2040 nowy", price="7.50",
        component_id=rp2040, latitude=50.06, longitude=19.94,
    )
    assert body["price"] == 7.5
    assert body["seller"]["username"] == "mrrooby"
    assert body["is_active"] and body["trust_rank"] == "new"
    assert body["item"]["item_type"] == "component"
    assert await _points(db_session, "mrrooby") == before + 5
    event = await db_session.scalar(
        select(PointEvent).where(PointEvent.action == "listing_added", PointEvent.ref_id == body["id"])
    )
    assert event is not None


async def test_create_validation(api_client: httpx.AsyncClient) -> None:
    cases = [
        {"type": "give", "title": "x", "price": "5.00"},  # cena tylko dla sell
        {"type": "give", "title": "x", "component_id": 1, "device_id": 1},
        {"type": "give", "title": "x", "latitude": 50.0},
        {"type": "give", "title": "   "},
        {"type": "sell", "title": "x", "price": "-1"},
        {"type": "give", "title": "x", "latitude": 91, "longitude": 0},
    ]
    for payload in cases:
        response = await api_client.post("/api/listings", json=payload, headers=MRROOBY)
        assert response.status_code == 422, payload
    missing = await api_client.post(
        "/api/listings", json={"type": "give", "title": "x", "component_id": 999999}, headers=MRROOBY
    )
    assert missing.status_code == 404


async def test_patch_and_close_only_by_author(api_client: httpx.AsyncClient) -> None:
    created = await _create(api_client, MRROOBY, type="sell", price="10.00")
    url = f"/api/listings/{created['id']}"

    assert (await api_client.patch(url, json={"title": "Cudze"}, headers=HARRY)).status_code == 403
    assert (await api_client.delete(url, headers=HARRY)).status_code == 403
    assert (await api_client.patch(url, json={"title": "x"})).status_code == 401

    patched = await api_client.patch(url, json={"title": "Nowy tytuł", "price": "12.00"}, headers=MRROOBY)
    assert patched.status_code == 200
    assert patched.json()["title"] == "Nowy tytuł"
    assert patched.json()["price"] == 12.0

    # Zmiana typu na give przy zostawionej cenie jest niespójna.
    assert (await api_client.patch(url, json={"type": "give"}, headers=MRROOBY)).status_code == 422
    ok = await api_client.patch(url, json={"type": "give", "price": None}, headers=MRROOBY)
    assert ok.status_code == 200 and ok.json()["price"] is None

    closed = await api_client.delete(url, headers=MRROOBY)
    assert closed.status_code == 204
    assert (await api_client.get(url)).json()["is_active"] is False

    assert (await api_client.patch("/api/listings/999999", json={"title": "x"}, headers=MRROOBY)).status_code == 404


async def test_sold_flow(api_client: httpx.AsyncClient, db_session: AsyncSession) -> None:
    created = await _create(api_client, MRROOBY, type="sell", price="20.00")
    url = f"/api/listings/{created['id']}/sold"
    seller_before = await _points(db_session, "mrrooby")
    buyer_before = await _points(db_session, "harry")

    body = {"sold_price": "18.50", "buyer_username": "harry"}
    assert (await api_client.post(url, json=body)).status_code == 401
    assert (await api_client.post(url, json=body, headers=HARRY)).status_code == 403
    self_buy = await api_client.post(url, json={"sold_price": "1", "buyer_username": "mrrooby"}, headers=MRROOBY)
    assert self_buy.status_code == 422
    unknown = await api_client.post(url, json={"sold_price": "1", "buyer_username": "nikt"}, headers=MRROOBY)
    assert unknown.status_code == 404

    response = await api_client.post(url, json=body, headers=MRROOBY)
    assert response.status_code == 200, response.text
    sold = response.json()
    assert sold["sold_price"] == 18.5
    assert sold["buyer_username"] == "harry"
    assert sold["sold_at"] is not None
    assert sold["is_active"] is False

    assert await _points(db_session, "mrrooby") == seller_before + 10
    assert await _points(db_session, "harry") == buyer_before + 5
    actions = set(
        await db_session.scalars(select(PointEvent.action).where(PointEvent.ref_id == created["id"]))
    )
    assert {"item_sold", "item_bought"} <= actions

    again = await api_client.post(url, json=body, headers=MRROOBY)
    assert again.status_code == 409
    # Sprzedanego ogłoszenia nie można edytować.
    patch = await api_client.patch(f"/api/listings/{created['id']}", json={"title": "x"}, headers=MRROOBY)
    assert patch.status_code == 409


async def test_give_closed_with_zero_price(api_client: httpx.AsyncClient) -> None:
    created = await _create(api_client, MRROOBY, type="give")
    url = f"/api/listings/{created['id']}/sold"
    paid = await api_client.post(url, json={"sold_price": "5", "buyer_username": "harry"}, headers=MRROOBY)
    assert paid.status_code == 422
    response = await api_client.post(url, json={"buyer_username": "harry"}, headers=MRROOBY)
    assert response.status_code == 200, response.text
    assert response.json()["sold_price"] == 0.0
    assert response.json()["is_active"] is False


async def test_sold_rules_per_type(api_client: httpx.AsyncClient) -> None:
    sell = await _create(api_client, MRROOBY, type="sell", price="20.00")
    no_price = await api_client.post(
        f"/api/listings/{sell['id']}/sold", json={"buyer_username": "harry"}, headers=MRROOBY
    )
    assert no_price.status_code == 422
    for type_ in ("seek", "trade"):
        created = await _create(api_client, MRROOBY, type=type_)
        response = await api_client.post(
            f"/api/listings/{created['id']}/sold",
            json={"sold_price": "0", "buyer_username": "harry"},
            headers=MRROOBY,
        )
        assert response.status_code == 422


async def test_faults(api_client: httpx.AsyncClient, db_session: AsyncSession) -> None:
    created = await _create(api_client, MRROOBY, type="sell", price="100.00")
    url = f"/api/listings/{created['id']}/faults"
    gpu = await db_session.scalar(select(Component.id).limit(1))

    assert (await api_client.post(url, json={"description": "x"})).status_code == 401
    assert (await api_client.post(url, json={"description": "x"}, headers=HARRY)).status_code == 403
    assert (await api_client.post(url, json={"description": "  "}, headers=MRROOBY)).status_code == 422
    assert (
        await api_client.post(url, json={"description": "x", "component_id": 999999}, headers=MRROOBY)
    ).status_code == 404

    response = await api_client.post(
        url, json={"description": "Uszkodzone GPU", "component_id": gpu}, headers=MRROOBY
    )
    assert response.status_code == 201
    fault = response.json()
    assert fault["listing_id"] == created["id"]
    assert fault["component_id"] == gpu

    detail = (await api_client.get(f"/api/listings/{created['id']}")).json()
    assert [f["description"] for f in detail["faults"]] == ["Uszkodzone GPU"]
    assert (
        await api_client.post("/api/listings/999999/faults", json={"description": "x"}, headers=MRROOBY)
    ).status_code == 404


async def test_trust_rank_from_points(api_client: httpx.AsyncClient, db_session: AsyncSession) -> None:
    created = await _create(api_client, MRROOBY, title="Zaufane ogłoszenie")
    listing = await db_session.get(Listing, created["id"])
    listing.trust_points = 60
    await db_session.commit()

    detail = (await api_client.get(f"/api/listings/{created['id']}")).json()
    assert detail["trust_points"] == 60
    assert detail["trust_rank"] == "trusted"

    trusted = (await api_client.get("/api/listings", params={"trust_rank": "trusted"})).json()
    assert [i["id"] for i in trusted["items"]] == [created["id"]]
    verified = (await api_client.get("/api/listings", params={"trust_rank": "verified"})).json()
    assert verified["total"] == 0
