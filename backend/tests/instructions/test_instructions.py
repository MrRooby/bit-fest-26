"""Instrukcje: lista, szczegóły, dodawanie z punktami, edycja i miękkie usuwanie przez autora."""

from sqlalchemy import select

from app.core.models import Component, Instruction, InstructionComponent, PointEvent, User

ME = {"X-User": "mrrooby"}
OTHER = {"X-User": "harry"}


async def _component_id(db_session, part_number: str) -> int:
    return await db_session.scalar(select(Component.id).where(Component.part_number == part_number))


async def _create(api_client, headers, **body) -> dict:
    response = await api_client.post("/api/instructions", headers=headers, json=body)
    assert response.status_code == 201, response.text
    return response.json()


async def test_list_and_filters(api_client, db_session) -> None:
    response = await api_client.get("/api/instructions")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 11
    titles = {i["title"]: i for i in body["items"]}
    assert titles["Migacz LED na NE555"]["component_count"] == 1
    assert titles["Zegar z wyświetlaczem LED na ATmega328P"]["component_count"] == 4

    l7805 = await _component_id(db_session, "L7805")
    filtered = await api_client.get("/api/instructions", params={"component_id": l7805})
    assert {i["title"] for i in filtered.json()["items"]} == {
        "Echo (delay) na PT2399",
        "Zegar z wyświetlaczem LED na ATmega328P",
    }
    assert filtered.json()["total"] == 2

    search = await api_client.get("/api/instructions", params={"q": "ne555"})
    assert [i["title"] for i in search.json()["items"]] == ["Migacz LED na NE555"]

    page = await api_client.get("/api/instructions", params={"limit": 3, "offset": 9})
    assert page.json()["total"] == 11
    assert len(page.json()["items"]) == 2


async def test_detail(api_client, db_session) -> None:
    instruction_id = await db_session.scalar(
        select(Instruction.id).where(Instruction.title == "Wzmacniacz audio z TDA2030A z głośników komputerowych")
    )
    response = await api_client.get(f"/api/instructions/{instruction_id}")
    assert response.status_code == 200
    body = response.json()
    assert body["content"].strip()
    assert body["author"]["username"]
    assert {(c["part_number"], c["quantity"]) for c in body["components"]} == {("TDA2030A", 1), ("1N4007", 2)}
    assert body["images"] == []
    assert (await api_client.get("/api/instructions/999999")).status_code == 404


async def test_write_requires_x_user(api_client) -> None:
    assert (await api_client.post("/api/instructions", json={"title": "a", "content": "b"})).status_code == 401
    assert (await api_client.patch("/api/instructions/1", json={"title": "a"})).status_code == 401
    assert (await api_client.delete("/api/instructions/1")).status_code == 401


async def test_create_awards_points(api_client, db_session) -> None:
    ne555 = await _component_id(db_session, "NE555")
    lm386 = await _component_id(db_session, "LM386")
    before = await db_session.scalar(select(User.points).where(User.username == "mrrooby"))

    created = await _create(
        api_client,
        ME,
        title="Syrena na NE555 i LM386",
        content="## Kroki\n1. Złóż.",
        components=[{"component_id": ne555, "quantity": 2}, {"component_id": lm386}],
    )
    assert created["author"]["username"] == "mrrooby"
    assert {(c["part_number"], c["quantity"]) for c in created["components"]} == {("NE555", 2), ("LM386", 1)}

    await db_session.rollback()  # nowy snapshot po zapisie przez API
    after = await db_session.scalar(select(User.points).where(User.username == "mrrooby"))
    assert after == before + 20
    event = await db_session.scalar(
        select(PointEvent).where(PointEvent.action == "instruction_added", PointEvent.ref_id == created["id"])
    )
    assert event is not None and event.points == 20


async def test_create_validation(api_client, db_session) -> None:
    ne555 = await _component_id(db_session, "NE555")
    dup = await api_client.post(
        "/api/instructions",
        headers=ME,
        json={"title": "x", "content": "y", "components": [{"component_id": ne555}, {"component_id": ne555}]},
    )
    assert dup.status_code == 422
    empty = await api_client.post("/api/instructions", headers=ME, json={"title": "", "content": "y"})
    assert empty.status_code == 422
    unknown = await api_client.post(
        "/api/instructions", headers=ME, json={"title": "x", "content": "y", "components": [{"component_id": 999_999}]}
    )
    assert unknown.status_code == 404


async def test_update_only_author_and_replace_components(api_client, db_session) -> None:
    ne555 = await _component_id(db_session, "NE555")
    lm386 = await _component_id(db_session, "LM386")
    tl072 = await _component_id(db_session, "TL072")
    created = await _create(
        api_client, ME, title="Do edycji", content="treść",
        components=[{"component_id": ne555}, {"component_id": lm386}],
    )
    url = f"/api/instructions/{created['id']}"

    assert (await api_client.patch(url, headers=OTHER, json={"title": "cudza"})).status_code == 403

    response = await api_client.patch(
        url,
        headers=ME,
        json={"title": "Po edycji", "components": [{"component_id": ne555, "quantity": 3}, {"component_id": tl072}]},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "Po edycji"
    assert body["content"] == "treść"
    assert {(c["part_number"], c["quantity"]) for c in body["components"]} == {("NE555", 3), ("TL072", 1)}

    # Usunięty komponent zostaje w bazie z deleted_at (dla paczek offline).
    await db_session.rollback()  # nowy snapshot po zapisie przez API
    removed = await db_session.scalar(
        select(InstructionComponent).where(
            InstructionComponent.instruction_id == created["id"], InstructionComponent.component_id == lm386
        )
    )
    assert removed is not None and removed.deleted_at is not None

    # Ponowne dodanie przywraca wpis.
    again = await api_client.patch(url, headers=ME, json={"components": [{"component_id": lm386}]})
    assert [c["part_number"] for c in again.json()["components"]] == ["LM386"]


async def test_soft_delete_only_author(api_client, db_session) -> None:
    ne555 = await _component_id(db_session, "NE555")
    created = await _create(
        api_client, ME, title="Do usunięcia", content="treść", components=[{"component_id": ne555}]
    )
    url = f"/api/instructions/{created['id']}"
    assert (await api_client.delete(url, headers=OTHER)).status_code == 403
    assert (await api_client.delete(url, headers=ME)).status_code == 204

    assert (await api_client.get(url)).status_code == 404
    assert (await api_client.get(f"{url}/missing", headers=ME)).status_code == 404
    assert (await api_client.patch(url, headers=ME, json={"title": "x"})).status_code == 404
    listed = await api_client.get("/api/instructions", params={"component_id": ne555})
    assert created["id"] not in {i["id"] for i in listed.json()["items"]}
    buildable = await api_client.get("/api/inventory/buildable", headers=ME)
    assert created["id"] not in {i["instruction_id"] for i in buildable.json()["items"]}

    await db_session.rollback()  # nowy snapshot po zapisie przez API
    row = await db_session.get(Instruction, created["id"])
    assert row is not None and row.deleted_at is not None
