"""`/instructions/{id}/missing`: braki liczone z zapasu (luzem i w urządzeniach) i kto może je mieć."""

from sqlalchemy import select

from app.core.models import Component, Instruction

ME = {"X-User": "mrrooby"}


async def _instruction_id(db_session, title: str) -> int:
    return await db_session.scalar(select(Instruction.id).where(Instruction.title == title))


async def _component_id(db_session, part_number: str) -> int:
    return await db_session.scalar(select(Component.id).where(Component.part_number == part_number))


async def _missing(api_client, db_session, title: str, user: str) -> dict:
    instruction_id = await _instruction_id(db_session, title)
    response = await api_client.get(f"/api/instructions/{instruction_id}/missing", headers={"X-User": user})
    assert response.status_code == 200, response.text
    return response.json()


def _by_part(body: dict) -> dict[str, dict]:
    return {m["part_number"]: m for m in body["missing"]}


async def test_requires_x_user(api_client, db_session) -> None:
    instruction_id = await _instruction_id(db_session, "Migacz LED na NE555")
    response = await api_client.get(f"/api/instructions/{instruction_id}/missing")
    assert response.status_code == 401
    assert (await api_client.get("/api/instructions/999999/missing", headers=ME)).status_code == 404


async def test_nothing_missing(api_client, db_session) -> None:
    body = await _missing(api_client, db_session, "Migacz LED na NE555", "mrrooby")
    assert body["required_count"] == body["owned_count"] == 1
    assert body["missing"] == []


async def test_holders_loose_and_in_devices_and_listings(api_client, db_session) -> None:
    body = await _missing(api_client, db_session, "Makropad USB na RP2040", "mrrooby")
    assert (body["owned_count"], body["required_count"]) == (0, 2)
    rp2040 = _by_part(body)["RP2040"]
    assert (rp2040["required"], rp2040["owned"], rp2040["missing"]) == (1, 0, 1)

    holders = {(h["username"], h["device"]["model"] if h["device"] else None): h for h in rp2040["holders"]}
    assert holders[("harry", None)]["quantity"] == 5
    # arcy_morderca ma RP2040 tylko w środku publicznej myszki.
    assert ("arcy_morderca", "Mouse (RP2040)") in holders

    # Tylko aktywne give/sell/trade: wymiana harry'ego tak, sprzedane ogłoszenia nie.
    listings = rp2040["listings"]
    assert [(lst["username"], lst["type"]) for lst in listings] == [("harry", "trade")]


async def test_private_stock_does_not_leak(api_client, db_session) -> None:
    # PT2399 ma tylko salaan i to prywatnie; ogłoszenie salaan to "seek", więc też się nie liczy.
    body = await _missing(api_client, db_session, "Echo (delay) na PT2399", "mrrooby")
    parts = _by_part(body)
    assert parts["PT2399"]["holders"] == []
    assert parts["PT2399"]["listings"] == []
    assert [h["username"] for h in parts["TL072"]["holders"]] == ["salaan"]

    # Prywatny Flipper Zero arcy_morderca też nie wycieka (CC1101 jest tylko w nim).
    cc1101 = await _component_id(db_session, "CC1101")
    created = await api_client.post(
        "/api/instructions",
        headers=ME,
        json={"title": "Pilot 433 MHz", "content": "treść", "components": [{"component_id": cc1101}]},
    )
    missing = await api_client.get(f"/api/instructions/{created.json()['id']}/missing", headers=ME)
    assert missing.json()["missing"][0]["holders"] == []


async def test_own_private_stock_counts_for_owner(api_client, db_session) -> None:
    body = await _missing(api_client, db_session, "Echo (delay) na PT2399", "salaan")
    assert (body["owned_count"], body["required_count"]) == (2, 3)
    assert set(_by_part(body)) == {"L7805"}


async def test_partial_quantity_from_device(api_client, db_session) -> None:
    # awrness: Tube Screamer daje NJM4558 x1 i 1N4148 x1, wymagane 1N4148 x2.
    body = await _missing(api_client, db_session, "Przester gitarowy w stylu Tube Screamera", "awrness")
    assert (body["owned_count"], body["required_count"]) == (1, 2)
    parts = _by_part(body)
    assert set(parts) == {"1N4148"}
    assert (parts["1N4148"]["owned"], parts["1N4148"]["missing"]) == (1, 1)
    # Sam siebie nie widzi jako osoby, która ma brakujący element.
    assert all(h["username"] != "awrness" for h in parts["1N4148"]["holders"])


async def test_listing_of_device_containing_component(api_client, db_session) -> None:
    # SM7225 jest w Fairphone 4: samara_morgaan ma go publicznie i wystawia na sprzedaż.
    sm7225 = await _component_id(db_session, "SM7225")
    created = await api_client.post(
        "/api/instructions",
        headers=ME,
        json={"title": "Serwer z telefonu", "content": "treść", "components": [{"component_id": sm7225}]},
    )
    body = (await api_client.get(f"/api/instructions/{created.json()['id']}/missing", headers=ME)).json()
    entry = body["missing"][0]
    assert [(h["username"], h["device"]["model"]) for h in entry["holders"]] == [("samara_morgaan", "Fairphone 4")]
    assert len(entry["listings"]) == 1
    listing = entry["listings"][0]
    assert (listing["username"], listing["type"], listing["device"]["model"]) == ("samara_morgaan", "sell", "Fairphone 4")
    assert listing["component_id"] is None
