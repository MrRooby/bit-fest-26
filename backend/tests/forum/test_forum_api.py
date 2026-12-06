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


# ---------------------------------------------------------------------------
# Tagi, filtrowanie i sortowanie
# ---------------------------------------------------------------------------
QFN = "Jak bezpiecznie wylutować układy QFN?"
TDA = "Wzmacniacz z TDA2030A z głośników komputerowych"


async def _titles(api_client, **params) -> list[str]:
    response = await api_client.get("/api/forum/threads", params=params)
    assert response.status_code == 200
    return [t["title"] for t in response.json()["items"]]


async def test_seeded_threads_have_tags(api_client) -> None:
    body = (await api_client.get("/api/forum/threads")).json()
    by_title = {t["title"]: t for t in body["items"]}
    assert by_title[QFN]["tags"] == ["lutowanie", "odzysk", "hot-air"]
    assert "zasilacz" in by_title[TDA]["tags"]


async def test_create_thread_normalizes_tags(api_client) -> None:
    response = await api_client.post(
        "/api/forum/threads",
        json={
            "title": "Zasilacz z laptopa",
            "content": "Da się go przerobić na 12 V?",
            "tags": ["  Zasilacz ", "Naprawa  Sprzętu", "#zasilacz", "", "!!!", "Łączówka_2"],
        },
        headers=HARRY,
    )
    assert response.status_code == 201
    body = response.json()
    assert body["tags"] == ["zasilacz", "naprawa-sprzętu", "łączówka_2"]
    detail = (await api_client.get(f"/api/forum/threads/{body['id']}")).json()
    assert detail["tags"] == body["tags"]


async def test_create_thread_without_tags(api_client) -> None:
    response = await api_client.post("/api/forum/threads", json={"title": "Bez tagów", "content": "x"}, headers=HARRY)
    assert response.status_code == 201
    assert response.json()["tags"] == []


async def test_tag_limits(api_client) -> None:
    too_many = {"title": "t", "content": "c", "tags": ["a", "b", "c", "d", "e", "f"]}
    assert (await api_client.post("/api/forum/threads", json=too_many, headers=HARRY)).status_code == 422
    too_long = {"title": "t", "content": "c", "tags": ["x" * 33]}
    assert (await api_client.post("/api/forum/threads", json=too_long, headers=HARRY)).status_code == 422
    # Powtórzenia liczą się raz.
    repeated = {"title": "Powtórki", "content": "c", "tags": ["a", "A", " a ", "b", "c", "d", "e"]}
    response = await api_client.post("/api/forum/threads", json=repeated, headers=HARRY)
    assert response.status_code == 201
    assert response.json()["tags"] == ["a", "b", "c", "d", "e"]


async def test_filter_by_tags(api_client) -> None:
    lutowanie = await _titles(api_client, tag="Lutowanie")
    assert QFN in lutowanie and TDA not in lutowanie

    odzysk = await _titles(api_client, tag="odzysk")
    assert QFN in odzysk and TDA in odzysk

    # Kilka tagów: wątek musi mieć wszystkie.
    both = await _titles(api_client, tag=["odzysk", "diy"])
    assert TDA in both and QFN not in both
    assert await _titles(api_client, tags="odzysk,diy") == both

    response = await api_client.get("/api/forum/threads", params={"tag": "nie-ma-takiego"})
    assert response.json()["items"] == [] and response.json()["total"] == 0


async def test_search_in_title_and_tags(api_client) -> None:
    by_title = await _titles(api_client, q="qfn")
    assert QFN in by_title and TDA not in by_title
    by_tag = await _titles(api_client, q="hot air")
    assert QFN in by_tag and TDA not in by_tag
    assert await _titles(api_client, q="100%_brak") == []


async def test_sorting(api_client) -> None:
    created = (
        await api_client.post("/api/forum/threads", json={"title": "Świeży bez odpowiedzi", "content": "?"}, headers=HARRY)
    ).json()

    newest = await _titles(api_client, sort="newest")
    assert newest[0] == "Świeży bez odpowiedzi"

    popular = (await api_client.get("/api/forum/threads", params={"sort": "popular"})).json()["items"]
    counts = [t["reply_count"] for t in popular]
    assert counts == sorted(counts, reverse=True)

    unanswered = (await api_client.get("/api/forum/threads", params={"sort": "unanswered"})).json()
    assert all(t["reply_count"] == 0 for t in unanswered["items"])
    assert unanswered["items"][0]["id"] == created["id"]
    assert QFN not in [t["title"] for t in unanswered["items"]]
    assert unanswered["total"] == len(unanswered["items"])

    assert (await api_client.get("/api/forum/threads", params={"sort": "zly"})).status_code == 422


async def test_popular_tags(api_client) -> None:
    response = await api_client.get("/api/forum/tags")
    assert response.status_code == 200
    tags = response.json()
    by_tag = {t["tag"]: t["thread_count"] for t in tags}
    assert by_tag["odzysk"] >= 2
    counts = [t["thread_count"] for t in tags]
    assert counts == sorted(counts, reverse=True)
    assert len((await api_client.get("/api/forum/tags", params={"limit": 1})).json()) == 1
