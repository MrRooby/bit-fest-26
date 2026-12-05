"""Testy API modułu `forum`: wątki, posty, punkty `forum_post_added`, uprawnienia autora."""

from sqlalchemy import func, select

from app.core.models import ForumThread, PointEvent, User

HARRY = {"X-User": "harry"}
SALAAN = {"X-User": "salaan"}


async def _points(db, username: str) -> int:
    await db.commit()  # nowy snapshot, żeby zobaczyć zapisy z API
    return await db.scalar(select(User.points).where(User.username == username))


async def test_list_threads_with_author_and_replies(api_client) -> None:
    response = await api_client.get("/api/forum/threads")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] >= 2
    by_title = {t["title"]: t for t in body["items"]}
    qfn = by_title["Jak bezpiecznie wylutować układy QFN?"]
    assert qfn["author"] == "salaan"
    assert qfn["reply_count"] == 2


async def test_writes_require_user(api_client) -> None:
    assert (await api_client.post("/api/forum/threads", json={"title": "x", "content": "y"})).status_code == 401
    assert (await api_client.post("/api/forum/threads/1/posts", json={"content": "y"})).status_code == 401
    assert (await api_client.patch("/api/forum/posts/1", json={"content": "y"})).status_code == 401
    assert (await api_client.delete("/api/forum/posts/1")).status_code == 401


async def test_create_thread_awards_points(api_client, db_session) -> None:
    before = await _points(db_session, "harry")
    response = await api_client.post(
        "/api/forum/threads", json={"title": "  Stacja lutownicza  ", "content": "Jaką polecacie?"}, headers=HARRY
    )
    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "Stacja lutownicza"
    assert body["author"] == "harry"
    assert len(body["posts"]) == 1
    post = body["posts"][0]
    assert post["author"] == "harry"
    assert post["content"] == "Jaką polecacie?"
    assert await _points(db_session, "harry") == before + 2
    assert post["author_level"] >= 1

    event = await db_session.scalar(
        select(PointEvent).where(PointEvent.action == "forum_post_added", PointEvent.ref_id == post["id"])
    )
    assert event is not None and event.points == 2


async def test_reply_awards_points_and_shows_in_thread(api_client, db_session) -> None:
    thread_id = await db_session.scalar(
        select(ForumThread.id).where(ForumThread.title == "Wzmacniacz z TDA2030A z głośników komputerowych")
    )
    before = await _points(db_session, "salaan")
    response = await api_client.post(
        f"/api/forum/threads/{thread_id}/posts", json={"content": "Dzięki, zadziałało."}, headers=SALAAN
    )
    assert response.status_code == 201
    assert response.json()["author"] == "salaan"
    assert await _points(db_session, "salaan") == before + 2

    thread = (await api_client.get(f"/api/forum/threads/{thread_id}")).json()
    assert thread["posts"][-1]["content"] == "Dzięki, zadziałało."
    assert [p["author"] for p in thread["posts"]][:2] == ["awrness", "samara_morgaan"]


async def test_missing_thread(api_client) -> None:
    assert (await api_client.get("/api/forum/threads/999999")).status_code == 404
    response = await api_client.post("/api/forum/threads/999999/posts", json={"content": "x"}, headers=HARRY)
    assert response.status_code == 404


async def test_empty_content_rejected(api_client) -> None:
    response = await api_client.post("/api/forum/threads", json={"title": "ok", "content": "   "}, headers=HARRY)
    assert response.status_code == 422


async def test_edit_and_delete_only_by_author(api_client, db_session) -> None:
    created = (
        await api_client.post("/api/forum/threads", json={"title": "Do edycji", "content": "v1"}, headers=HARRY)
    ).json()
    thread_id = created["id"]
    first_id = created["posts"][0]["id"]
    reply = (
        await api_client.post(f"/api/forum/threads/{thread_id}/posts", json={"content": "odp"}, headers=SALAAN)
    ).json()

    assert (await api_client.patch(f"/api/forum/posts/{first_id}", json={"content": "x"}, headers=SALAAN)).status_code == 403
    assert (await api_client.delete(f"/api/forum/posts/{first_id}", headers=SALAAN)).status_code == 403
    assert (await api_client.patch("/api/forum/posts/999999", json={"content": "x"}, headers=HARRY)).status_code == 404

    edited = await api_client.patch(f"/api/forum/posts/{first_id}", json={"content": "v2"}, headers=HARRY)
    assert edited.status_code == 200
    assert edited.json()["content"] == "v2"

    points_before = await _points(db_session, "salaan")
    assert (await api_client.delete(f"/api/forum/posts/{reply['id']}", headers=SALAAN)).status_code == 204
    # Usunięcie treści nie odbiera punktów.
    assert await _points(db_session, "salaan") == points_before
    posts = (await api_client.get(f"/api/forum/threads/{thread_id}")).json()["posts"]
    assert [p["id"] for p in posts] == [first_id]

    # Usunięcie ostatniego posta usuwa pusty wątek.
    assert (await api_client.delete(f"/api/forum/posts/{first_id}", headers=HARRY)).status_code == 204
    assert (await api_client.get(f"/api/forum/threads/{thread_id}")).status_code == 404
    await db_session.commit()
    assert await db_session.scalar(select(func.count()).select_from(ForumThread).where(ForumThread.id == thread_id)) == 0
