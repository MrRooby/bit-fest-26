"""Testy API modułu `notifications`: wiadomości, nowe mediany cen i oferty do moich `seek`."""

from datetime import timedelta
from decimal import Decimal

import httpx
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import Component, InventoryItem, Listing, User
from app.modules.prices.service import recompute_prices

MRROOBY = {"X-User": "mrrooby"}
HARRY = {"X-User": "harry"}
SALAAN = {"X-User": "salaan"}
AWRNESS = {"X-User": "awrness"}
ARCY = {"X-User": "arcy_morderca"}


async def _user_ids(db: AsyncSession) -> dict[str, int]:
    rows = await db.execute(select(User.username, User.id))
    return dict(rows.all())


async def _new_component(db: AsyncSession, part: str, owner: int) -> int:
    comp = Component(part_number=part, name=f"Test {part}", created_by=owner)
    db.add(comp)
    await db.commit()
    return comp.id


async def _notifications(client: httpx.AsyncClient, headers: dict, **params) -> list[dict]:
    response = await client.get("/api/notifications", headers=headers, params={"limit": 200, **params})
    assert response.status_code == 200, response.text
    return response.json()["items"]


async def _listing(client: httpx.AsyncClient, headers: dict, **fields) -> int:
    body = {"type": "sell", "title": "Zasilacz ATX", "price": "50.00", **fields}
    response = await client.post("/api/listings", json=body, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def test_requires_user(api_client: httpx.AsyncClient) -> None:
    assert (await api_client.get("/api/notifications")).status_code == 401
    assert (await api_client.get("/api/notifications", headers={"X-User": "nikt_taki"})).status_code == 404


async def test_page_shape_and_default_since(api_client: httpx.AsyncClient) -> None:
    body = (await api_client.get("/api/notifications", headers=ARCY)).json()
    assert set(body) == {"items", "total", "limit", "offset", "since", "now"}
    assert body["limit"] == 50 and body["offset"] == 0
    # Domyślnie ostatnie 7 dni.
    from datetime import datetime

    since, now = datetime.fromisoformat(body["since"]), datetime.fromisoformat(body["now"])
    assert now - since == timedelta(days=7)


async def test_unread_messages_grouped_per_conversation(api_client: httpx.AsyncClient) -> None:
    listing = await _listing(api_client, MRROOBY)
    url = f"/api/listings/{listing}/messages"
    for body in ("Aktualne?", "Mogę odebrać jutro"):
        assert (await api_client.post(url, json={"body": body}, headers=HARRY)).status_code == 201

    mine = [n for n in await _notifications(api_client, MRROOBY) if n["listing_id"] == listing]
    assert len(mine) == 1
    note = mine[0]
    assert note["type"] == "message"
    assert note["id"] == f"message:{listing}:harry"
    assert note["title"] == "Nowe wiadomości"
    assert note["count"] == 2
    assert "2 nowe wiadomości" in note["body"] and "Zasilacz ATX" in note["body"]
    # Jestem wystawiającym: rozmowę otwiera się z `with=harry`.
    assert note["with_username"] == "harry"
    # Wiadomości do mnie nie są filtrowane po `since`.
    future = (await _notifications(api_client, MRROOBY, since="2999-01-01T00:00:00"))
    assert any(n["listing_id"] == listing for n in future)

    # Odpowiedź wystawiającego: zainteresowany dostaje powiadomienie bez `with`.
    reply = await api_client.post(url, json={"body": "Tak", "to": "harry"}, headers=MRROOBY)
    assert reply.status_code == 201
    harry = [n for n in await _notifications(api_client, HARRY) if n["listing_id"] == listing]
    assert len(harry) == 1
    assert harry[0]["title"] == "Nowa wiadomość" and harry[0]["with_username"] is None

    # Otwarcie rozmowy oznacza wiadomości jako przeczytane: powiadomienie znika.
    assert (await api_client.get(url, params={"with": "harry"}, headers=MRROOBY)).status_code == 200
    assert not [n for n in await _notifications(api_client, MRROOBY) if n["listing_id"] == listing]


async def test_new_offer_for_my_seek(api_client: httpx.AsyncClient, db_session: AsyncSession) -> None:
    users = await _user_ids(db_session)
    comp_id = await _new_component(db_session, "TEST-SEEK", users["mrrooby"])
    other_id = await _new_component(db_session, "TEST-OTHER", users["mrrooby"])
    await _listing(api_client, SALAAN, type="seek", title="Szukam", price=None, component_id=comp_id)

    offer = await _listing(api_client, HARRY, title="Mam", price="12.50", component_id=comp_id)
    gift = await _listing(api_client, AWRNESS, type="give", title="Oddam", price=None, component_id=comp_id)
    # Nie liczą się: inny przedmiot, czyjeś `seek`, moje własne ogłoszenie, zamknięte ogłoszenie.
    other = await _listing(api_client, HARRY, title="Inne", component_id=other_id)
    seek = await _listing(api_client, HARRY, type="seek", title="Też szukam", price=None, component_id=comp_id)
    own = await _listing(api_client, SALAAN, type="give", title="Moje", price=None, component_id=comp_id)
    closed = await _listing(api_client, ARCY, title="Zamknięte", component_id=comp_id)
    assert (await api_client.delete(f"/api/listings/{closed}", headers=ARCY)).status_code == 204

    notes = [n for n in await _notifications(api_client, SALAAN) if n["type"] == "listing"]
    by_listing = {n["listing_id"]: n for n in notes}
    assert offer in by_listing and gift in by_listing
    assert not {other, seek, own, closed} & set(by_listing)

    note = by_listing[offer]
    assert note["id"] == f"listing:{offer}"
    assert note["title"] == "Nowa oferta"
    assert note["item_type"] == "component" and note["item_id"] == comp_id
    assert "harry sprzedaje" in note["body"] and "TEST-SEEK" in note["body"] and "12,50 zł" in note["body"]
    assert "awrness oddaje" in by_listing[gift]["body"]

    # Ogłoszenia sprzed `since` się nie liczą.
    later = await _notifications(api_client, SALAAN, since="2999-01-01T00:00:00")
    assert not [n for n in later if n["type"] == "listing"]
    # Osoba, która tego nie szuka, nie dostaje powiadomienia.
    assert not [n for n in await _notifications(api_client, MRROOBY) if n.get("listing_id") == offer]


async def test_new_median_for_my_items(api_client: httpx.AsyncClient, db_session: AsyncSession) -> None:
    users = await _user_ids(db_session)
    stock_comp = await _new_component(db_session, "TEST-PRICE-STOCK", users["mrrooby"])
    listed_comp = await _new_component(db_session, "TEST-PRICE-LISTED", users["mrrooby"])
    old_comp = await _new_component(db_session, "TEST-PRICE-OLD", users["mrrooby"])
    now = await db_session.scalar(select(func.now()))

    db_session.add(InventoryItem(user_id=users["awrness"], component_id=stock_comp, quantity=1, is_public=False))
    db_session.add(InventoryItem(user_id=users["awrness"], component_id=old_comp, quantity=1))
    db_session.add(Listing(user_id=users["awrness"], type="sell", title="Na sprzedaż",
                           component_id=listed_comp, price=Decimal("40")))
    sales = [(stock_comp, "10", 1), (stock_comp, "30", 2), (listed_comp, "25", 1), (old_comp, "5", 30)]
    for comp_id, price, days in sales:
        db_session.add(Listing(
            user_id=users["harry"], type="sell", title="t", component_id=comp_id, is_active=False,
            sold_price=Decimal(price), buyer_id=users["salaan"], sold_at=now - timedelta(days=days),
        ))
    await db_session.commit()

    # Przed przeliczeniem mediany nie ma, więc nie ma powiadomienia.
    before = [n for n in await _notifications(api_client, AWRNESS) if n["type"] == "price"]
    assert not {stock_comp, listed_comp} & {n["item_id"] for n in before}

    await recompute_prices(db_session, now=now)

    notes = {n["item_id"]: n for n in await _notifications(api_client, AWRNESS) if n["type"] == "price"}
    assert stock_comp in notes and listed_comp in notes
    # Sprzedaż sprzed `since` (domyślnie 7 dni) nie daje powiadomienia.
    assert old_comp not in notes
    note = notes[stock_comp]
    assert note["id"] == f"price:component:{stock_comp}"
    assert note["title"] == "Nowa mediana ceny"
    assert note["item_type"] == "component"
    assert "TEST-PRICE-STOCK" in note["body"] and "20,00 zł" in note["body"] and "z 2 sprzedaży" in note["body"]
    # Czas powiadomienia: najnowsza sprzedaż wliczona do mediany.
    assert note["created_at"].startswith((now - timedelta(days=1)).isoformat()[:19])

    # Z `since` po sprzedażach powiadomień o cenie nie ma; inni nie dostają moich.
    later = await _notifications(api_client, AWRNESS, since=now.isoformat())
    assert not [n for n in later if n["type"] == "price"]
    arcy = await _notifications(api_client, ARCY)
    assert not {stock_comp, listed_comp} & {n["item_id"] for n in arcy if n["type"] == "price"}


async def test_paging(api_client: httpx.AsyncClient) -> None:
    listing_a = await _listing(api_client, MRROOBY, title="A")
    listing_b = await _listing(api_client, MRROOBY, title="B")
    for listing in (listing_a, listing_b):
        url = f"/api/listings/{listing}/messages"
        assert (await api_client.post(url, json={"body": "hej"}, headers=SALAAN)).status_code == 201
    full = (await api_client.get("/api/notifications", headers=MRROOBY, params={"limit": 200})).json()
    assert full["total"] >= 2
    times = [n["created_at"] for n in full["items"]]
    assert times == sorted(times, reverse=True)
    first = (await api_client.get("/api/notifications", headers=MRROOBY, params={"limit": 1, "offset": 1})).json()
    assert first["total"] == full["total"] and len(first["items"]) == 1
    assert first["items"][0]["id"] == full["items"][1]["id"]
