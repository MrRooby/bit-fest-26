"""Testy API modułu `votes`: waga głosu z limitem, cofanie, duplikaty, własna treść."""

from datetime import datetime

from sqlalchemy import select, update

from app.core.models import Component, ContentVote, Device, Listing, User
from app.core.points import vote_weight_for


async def _user(db, username: str) -> User:
    return await db.scalar(
        select(User).where(User.username == username).execution_options(populate_existing=True)
    )


async def _set_points(db, username: str, points: int) -> None:
    await db.execute(update(User).where(User.username == username).values(points=points))
    await db.commit()


async def _vote(client, username: str, item_type: str, item_id: int):
    return await client.post(
        "/api/votes", json={"item_type": item_type, "item_id": item_id}, headers={"X-User": username}
    )


async def _unvote(client, username: str, item_type: str, item_id: int):
    return await client.request(
        "DELETE", "/api/votes", json={"item_type": item_type, "item_id": item_id}, headers={"X-User": username}
    )


async def test_vote_requires_user(api_client) -> None:
    response = await api_client.post("/api/votes", json={"item_type": "component", "item_id": 1})
    assert response.status_code == 401
    response = await api_client.request("DELETE", "/api/votes", json={"item_type": "component", "item_id": 1})
    assert response.status_code == 401


async def test_vote_weight_is_level_and_duplicate_rejected(api_client, db_session) -> None:
    component = await db_session.scalar(select(Component).order_by(Component.id).limit(1))
    harry = await _user(db_session, "harry")
    expected = vote_weight_for(harry.points)

    response = await _vote(api_client, "harry", "component", component.id)
    assert response.status_code == 201
    body = response.json()
    assert body["weight"] == expected
    assert body["trust_points"] == component.trust_points + expected
    assert body["voted"] is True

    await db_session.commit()  # nowy snapshot transakcji, żeby zobaczyć zapis z API
    stored = await db_session.scalar(
        select(ContentVote.weight).where(
            ContentVote.user_id == harry.id, ContentVote.item_type == "component",
            ContentVote.item_id == component.id,
        )
    )
    assert stored == expected

    assert (await _vote(api_client, "harry", "component", component.id)).status_code == 409


async def test_vote_weight_capped(api_client, db_session) -> None:
    await _set_points(db_session, "awrness", 10_000)
    device = await db_session.scalar(select(Device).order_by(Device.id).limit(1))

    response = await _vote(api_client, "awrness", "device", device.id)
    assert response.status_code == 201
    body = response.json()
    assert body["weight"] == 5
    assert body["trust_points"] == device.trust_points + 5
    assert body["trust_rank"] == ("confirmed" if device.trust_points + 5 >= 10 else "new")


async def test_unvote_subtracts_stored_weight(api_client, db_session) -> None:
    await _set_points(db_session, "salaan", 450)  # poziom 5 → waga 5
    device = await db_session.scalar(select(Device).order_by(Device.id.desc()).limit(1))
    before = device.trust_points

    assert (await _vote(api_client, "salaan", "device", device.id)).json()["weight"] == 5
    # Spadek punktów po głosowaniu nie zmienia zapisanej wagi.
    await _set_points(db_session, "salaan", 0)

    response = await _unvote(api_client, "salaan", "device", device.id)
    assert response.status_code == 200
    body = response.json()
    assert body["weight"] == 5
    assert body["voted"] is False
    assert body["trust_points"] == before

    # Ponowne cofnięcie: głosu już nie ma.
    assert (await _unvote(api_client, "salaan", "device", device.id)).status_code == 404


async def test_unvote_seed_vote_on_listing(api_client, db_session) -> None:
    listing = await db_session.scalar(select(Listing).where(Listing.title == "Oddam routery TP-Link"))
    voter_id = await db_session.scalar(
        select(ContentVote.user_id).where(
            ContentVote.item_type == "listing", ContentVote.item_id == listing.id
        ).limit(1)
    )
    voter = await db_session.get(User, voter_id)
    response = await _unvote(api_client, voter.username, "listing", listing.id)
    assert response.status_code == 200
    assert response.json()["trust_points"] == listing.trust_points - 1


async def test_unvote_never_below_zero(api_client, db_session) -> None:
    listing = await db_session.scalar(select(Listing).where(Listing.title == "Szukam Tube Screamera do naprawy"))
    assert (await _vote(api_client, "mrrooby", "listing", listing.id)).status_code == 201
    await db_session.execute(update(Listing).where(Listing.id == listing.id).values(trust_points=0))
    await db_session.commit()

    response = await _unvote(api_client, "mrrooby", "listing", listing.id)
    assert response.status_code == 200
    assert response.json()["trust_points"] == 0


async def test_cannot_vote_on_own_content(api_client, db_session) -> None:
    listing = await db_session.scalar(select(Listing).where(Listing.title == "Oddam routery TP-Link"))
    response = await _vote(api_client, "mrrooby", "listing", listing.id)
    assert response.status_code == 403

    component = await db_session.scalar(select(Component).order_by(Component.id).limit(1))
    owner = await db_session.get(User, component.created_by)
    assert (await _vote(api_client, owner.username, "component", component.id)).status_code == 403


async def test_vote_on_missing_or_deleted_item(api_client, db_session) -> None:
    assert (await _vote(api_client, "harry", "listing", 999_999)).status_code == 404
    assert (await _vote(api_client, "harry", "device", 999_999)).status_code == 404

    component = await db_session.scalar(select(Component).order_by(Component.id.desc()).limit(1))
    await db_session.execute(
        update(Component).where(Component.id == component.id).values(deleted_at=datetime(2026, 1, 1))
    )
    await db_session.commit()
    assert (await _vote(api_client, "harry", "component", component.id)).status_code == 404


async def test_invalid_item_type(api_client) -> None:
    response = await _vote(api_client, "harry", "instruction", 1)
    assert response.status_code == 422
