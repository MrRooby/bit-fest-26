"""Testy API modułu `users`: lista, tworzenie, profile, historia punktów, ranking."""

from sqlalchemy import select

from app.core.models import User
from app.core.points import level_for

ME = {"X-User": "mrrooby"}


async def test_list_users_paged_without_email(api_client) -> None:
    response = await api_client.get("/api/users", params={"limit": 3})
    assert response.status_code == 200
    body = response.json()
    assert body["total"] >= 6
    assert body["limit"] == 3 and body["offset"] == 0
    assert len(body["items"]) == 3
    for item in body["items"]:
        assert set(item) == {"username", "points", "level", "avatar_url"}


async def test_create_user_and_conflicts(api_client, db_session) -> None:
    response = await api_client.post("/api/users", json={"username": "nowy_lutownik", "email": "nowy@example.com"})
    assert response.status_code == 201
    body = response.json()
    assert body["username"] == "nowy_lutownik"
    assert body["points"] == 0 and body["level"] == 1
    assert "password_hash" not in body

    user = await db_session.scalar(select(User).where(User.username == "nowy_lutownik"))
    assert user.password_hash == "!"

    dup_name = await api_client.post("/api/users", json={"username": "MRROOBY", "email": "inny@example.com"})
    assert dup_name.status_code == 409
    dup_mail = await api_client.post("/api/users", json={"username": "ktos_inny", "email": "nowy@example.com"})
    assert dup_mail.status_code == 409


async def test_create_user_validation(api_client) -> None:
    assert (await api_client.post("/api/users", json={"username": "a b", "email": "x@example.com"})).status_code == 422
    assert (await api_client.post("/api/users", json={"username": "abcd", "email": "bez-malpy"})).status_code == 422
    assert (await api_client.post("/api/users", json={"username": "me", "email": "me@example.com"})).status_code == 422


async def test_me_requires_header(api_client) -> None:
    assert (await api_client.get("/api/users/me")).status_code == 401
    assert (await api_client.get("/api/users/me", headers={"X-User": "nie_ma_takiego"})).status_code == 404


async def test_me_profile(api_client, db_session) -> None:
    user = await db_session.scalar(select(User).where(User.username == "mrrooby"))
    response = await api_client.get("/api/users/me", headers=ME)
    assert response.status_code == 200
    body = response.json()
    assert body["username"] == "mrrooby"
    assert body["email"] == user.email
    assert body["points"] == user.points
    assert body["level"] == level_for(user.points)
    assert "password_hash" not in body


async def test_public_profile_hides_email_and_lists_active_listings(api_client) -> None:
    response = await api_client.get("/api/users/mrrooby")
    assert response.status_code == 200
    body = response.json()
    assert "email" not in body and "password_hash" not in body
    titles = {listing["title"] for listing in body["listings"]}
    # „ESP32 z demontażu” jest sprzedane (nieaktywne), więc go nie ma.
    assert titles == {"Oddam routery TP-Link"}
    assert body["listings"][0]["trust_rank"] == "new"
    assert (await api_client.get("/api/users/nie_ma_takiego")).status_code == 404


async def test_my_points_history(api_client) -> None:
    assert (await api_client.get("/api/users/me/points")).status_code == 401
    response = await api_client.get("/api/users/me/points", headers=ME)
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == len(body["items"]) > 0
    actions = {event["action"] for event in body["items"]}
    assert "listing_added" in actions


async def test_leaderboard_sorted_by_points(api_client) -> None:
    response = await api_client.get("/api/leaderboard")
    assert response.status_code == 200
    items = response.json()["items"]
    points = [item["points"] for item in items]
    assert points == sorted(points, reverse=True)
    assert [item["position"] for item in items] == list(range(1, len(items) + 1))
    assert all("email" not in item for item in items)


async def test_system_user_hidden(api_client) -> None:
    users = (await api_client.get("/api/users", params={"limit": 200})).json()
    assert "system" not in {u["username"] for u in users["items"]}
    assert users["total"] == len(users["items"])
    board = (await api_client.get("/api/leaderboard", params={"limit": 200})).json()
    assert "system" not in {u["username"] for u in board["items"]}
    assert board["total"] == len(board["items"])
    assert (await api_client.get("/api/users/system")).status_code == 404


async def test_system_inventory_hidden(api_client) -> None:
    assert (await api_client.get("/api/users/system/inventory")).status_code == 404
