"""Testy API modułu `messages`: czat przy ogłoszeniach (jak na OLX)."""

import httpx

MRROOBY = {"X-User": "mrrooby"}
HARRY = {"X-User": "harry"}
SALAAN = {"X-User": "salaan"}


async def _listing(client: httpx.AsyncClient, headers: dict, **fields) -> int:
    body = {"type": "sell", "title": "Zasilacz ATX", "price": "50.00", **fields}
    response = await client.post("/api/listings", json=body, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def test_chat_flow(api_client: httpx.AsyncClient) -> None:
    listing = await _listing(api_client, MRROOBY)
    url = f"/api/listings/{listing}/messages"

    assert (await api_client.post(url, json={"body": "hej"})).status_code == 401
    # Wystawiający nie zaczyna rozmowy sam.
    first = await api_client.post(url, json={"body": "hej", "to": "harry"}, headers=MRROOBY)
    assert first.status_code == 403

    sent = await api_client.post(url, json={"body": "Aktualne?"}, headers=HARRY)
    assert sent.status_code == 201, sent.text
    assert sent.json()["sender"] == "harry" and sent.json()["recipient"] == "mrrooby"
    # Zainteresowany pisze tylko z wystawiającym.
    wrong = await api_client.post(url, json={"body": "x", "to": "salaan"}, headers=HARRY)
    assert wrong.status_code == 403

    assert (await api_client.get("/api/messages/unread", headers=MRROOBY)).json() == {"unread": 1}
    # Wystawiający musi wskazać rozmówcę.
    assert (await api_client.post(url, json={"body": "tak"}, headers=MRROOBY)).status_code == 422
    reply = await api_client.post(url, json={"body": "Tak, aktualne", "to": "harry"}, headers=MRROOBY)
    assert reply.status_code == 201

    convs = (await api_client.get("/api/messages", headers=MRROOBY)).json()
    mine = [c for c in convs["items"] if c["listing_id"] == listing]
    assert len(mine) == 1
    assert mine[0]["with_username"] == "harry"
    assert mine[0]["last_message"]["body"] == "Tak, aktualne"
    assert mine[0]["unread"] == 1

    thread = await api_client.get(url, params={"with": "harry"}, headers=MRROOBY)
    assert [m["body"] for m in thread.json()["items"]] == ["Aktualne?", "Tak, aktualne"]
    assert (await api_client.get("/api/messages/unread", headers=MRROOBY)).json() == {"unread": 0}

    harry_view = await api_client.get(url, headers=HARRY)
    assert harry_view.json()["total"] == 2
    harry_convs = (await api_client.get("/api/messages", headers=HARRY)).json()
    assert any(c["listing_id"] == listing and c["unread"] == 0 for c in harry_convs["items"])

    # Inna osoba nie widzi rozmowy harry–mrrooby.
    other = await api_client.get(url, headers=SALAAN)
    assert other.json()["total"] == 0


async def test_closed_listing_blocks_new_conversation(api_client: httpx.AsyncClient) -> None:
    listing = await _listing(api_client, MRROOBY)
    url = f"/api/listings/{listing}/messages"
    assert (await api_client.post(url, json={"body": "Biorę"}, headers=HARRY)).status_code == 201
    assert (await api_client.delete(f"/api/listings/{listing}", headers=MRROOBY)).status_code == 204

    assert (await api_client.post(url, json={"body": "A ja?"}, headers=SALAAN)).status_code == 409
    # Istniejąca rozmowa trwa dalej.
    assert (await api_client.post(url, json={"body": "Kiedy odbiór?"}, headers=HARRY)).status_code == 201


async def test_errors(api_client: httpx.AsyncClient) -> None:
    assert (await api_client.post("/api/listings/999999/messages", json={"body": "x"}, headers=HARRY)).status_code == 404
    listing = await _listing(api_client, MRROOBY)
    url = f"/api/listings/{listing}/messages"
    assert (await api_client.post(url, json={"body": "   "}, headers=HARRY)).status_code == 422
    assert (await api_client.get(url, params={"with": "nikt_taki"}, headers=MRROOBY)).status_code == 404
    assert (await api_client.get(url, params={"with": "mrrooby"}, headers=MRROOBY)).status_code == 422
