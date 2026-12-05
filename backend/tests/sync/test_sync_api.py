"""Testy integracyjne modułu `sync` (paczki do pracy lokalnej) na MariaDB z danymi startowymi."""

import base64

from sqlalchemy import func, select, text, update

from app.core.models import Component, Device, Instruction, InstructionComponent, User

ME = {"X-User": "mrrooby"}
OLD = "2000-01-01 00:00:00"
SINCE_AFTER_OLD = "2020-01-01T00:00:00"
CATALOG_TABLES = ("components", "devices", "device_trade_names", "device_eans", "device_components")


async def _age_all(db_session, tables) -> None:
    """Przesuwa `updated_at` wszystkich wierszy w przeszłość (jawne ustawienie omija ON UPDATE)."""
    for table in tables:
        await db_session.execute(text(f"UPDATE {table} SET updated_at = :old"), {"old": OLD})
    await db_session.commit()


async def test_full_catalog_without_since(api_client, db_session) -> None:
    response = await api_client.get("/api/sync/catalog")
    assert response.status_code == 200
    body = response.json()
    assert body["since"] is None and body["cursor"]
    assert len(body["components"]) == 217
    assert len(body["devices"]) == 50
    assert body["device_trade_names"] and body["device_components"]
    assert body["images"] is None
    assert "listings" not in body
    component = body["components"][0]
    assert {"trust_points", "trust_rank", "updated_at", "deleted_at"} <= set(component)
    assert "trust_rank" in body["devices"][0]


async def test_invalid_since(api_client) -> None:
    assert (await api_client.get("/api/sync/catalog", params={"since": "wczoraj"})).status_code == 422


async def test_incremental_catalog_with_soft_deletes(api_client, db_session) -> None:
    await _age_all(db_session, CATALOG_TABLES)
    empty = (await api_client.get("/api/sync/catalog", params={"since": SINCE_AFTER_OLD})).json()
    assert all(empty[table] == [] for table in CATALOG_TABLES)

    cursor = empty["cursor"]
    device = (await api_client.post(
        "/api/devices", json={"manufacturer": "SyncCorp", "model": "S-1"}, headers=ME
    )).json()
    device_id = device["id"]
    component_id = await db_session.scalar(select(Component.id).order_by(Component.id).limit(1))
    await api_client.post(f"/api/devices/{device_id}/components", json={"component_id": component_id}, headers=ME)
    await api_client.post(f"/api/devices/{device_id}/trade-names", json={"trade_name": "Synchronik"}, headers=ME)
    await api_client.post(f"/api/devices/{device_id}/eans", json={"ean": "5900000000001"}, headers=ME)
    await api_client.delete(f"/api/devices/{device_id}/eans", params={"ean": "5900000000001"}, headers=ME)
    await api_client.delete(f"/api/devices/{device_id}/components", params={"component_id": component_id}, headers=ME)

    body = (await api_client.get("/api/sync/catalog", params={"since": cursor})).json()
    assert body["since"] is not None
    assert [d["id"] for d in body["devices"]] == [device_id]
    assert [t["trade_name"] for t in body["device_trade_names"]] == ["Synchronik"]
    assert body["device_trade_names"][0]["deleted_at"] is None
    assert [(e["ean"], e["deleted_at"] is not None) for e in body["device_eans"]] == [("5900000000001", True)]
    assert [(c["component_id"], c["deleted_at"] is not None) for c in body["device_components"]] == [
        (component_id, True)
    ]
    # Komponent się nie zmienił, więc nie wraca.
    assert body["components"] == []

    # Pełne pobranie pomija wiersze usunięte, przyrostowe je zwraca.
    full = (await api_client.get("/api/sync/catalog")).json()
    assert "5900000000001" not in [e["ean"] for e in full["device_eans"]]

    # Zmiana trust_points (głos) też trafia do paczki.
    await db_session.execute(update(Component).where(Component.id == component_id).values(trust_points=12))
    await db_session.commit()
    body = (await api_client.get("/api/sync/catalog", params={"since": cursor})).json()
    changed = [c for c in body["components"] if c["id"] == component_id]
    assert changed and changed[0]["trust_rank"] == "confirmed"


async def test_soft_deleted_device_visible_in_sync(api_client, db_session) -> None:
    device = await db_session.scalar(select(Device).where(Device.deleted_at.is_(None)).order_by(Device.id).limit(1))
    device_id = device.id
    await db_session.execute(update(Device).where(Device.id == device_id).values(deleted_at=func.now()))
    await db_session.commit()

    assert (await api_client.get(f"/api/devices/{device_id}")).status_code == 404
    body = (await api_client.get("/api/sync/catalog", params={"since": SINCE_AFTER_OLD})).json()
    rows = [d for d in body["devices"] if d["id"] == device_id]
    assert rows and rows[0]["deleted_at"] is not None
    full = (await api_client.get("/api/sync/catalog")).json()
    assert device_id not in [d["id"] for d in full["devices"]]


async def test_images_only_when_requested(api_client, db_session) -> None:
    user_id = await db_session.scalar(select(User.id).where(User.username == "mrrooby"))
    device_id = await db_session.scalar(select(Device.id).order_by(Device.id.desc()).limit(1))
    payload = b"\x89PNG\r\n\x1a\nfake"
    # Wiersze wstawiane przez UNHEX: aiomysql 0.3.2 z PyMySQL 1.2 nie przekazuje parametrów `bytes`.
    insert = text(
        "INSERT INTO images (item_type, item_id, data, mime_type, author, license, uploaded_by, deleted_at) "
        "VALUES (:item_type, :item_id, UNHEX(:data), 'image/png', :author, :license, :user_id, "
        "IF(:deleted, NOW(), NULL))"
    )
    for item_type, item_id, data, author, license_, deleted in (
        ("device", device_id, payload, "Ktoś", "CC BY-SA 4.0", False),
        ("listing", 1, b"x", None, None, False),
        ("component", 1, b"y", None, None, True),
    ):
        await db_session.execute(insert, {
            "item_type": item_type, "item_id": item_id, "data": data.hex(), "author": author,
            "license": license_, "user_id": user_id, "deleted": deleted,
        })
    await db_session.commit()

    assert (await api_client.get("/api/sync/catalog")).json()["images"] is None

    full = (await api_client.get("/api/sync/catalog", params={"images": "true"})).json()
    assert [(i["item_type"], i["item_id"]) for i in full["images"]] == [("device", device_id)]
    image = full["images"][0]
    assert base64.b64decode(image["data_base64"]) == payload
    assert image["license"] == "CC BY-SA 4.0" and image["author"] == "Ktoś"

    incremental = (await api_client.get(
        "/api/sync/catalog", params={"images": "true", "since": SINCE_AFTER_OLD}
    )).json()
    deleted = [i for i in incremental["images"] if i["item_type"] == "component"]
    assert deleted and deleted[0]["deleted_at"] is not None and deleted[0]["data_base64"] is None
    assert all(i["item_type"] != "listing" for i in incremental["images"])


async def test_instructions_sync(api_client, db_session) -> None:
    total = await db_session.scalar(select(func.count()).select_from(Instruction))
    links = await db_session.scalar(select(func.count()).select_from(InstructionComponent))
    full = (await api_client.get("/api/sync/instructions")).json()
    assert full["since"] is None and full["cursor"]
    assert len(full["instructions"]) == total > 0
    assert len(full["instruction_components"]) == links
    assert {"title", "content", "author_id", "updated_at", "deleted_at"} <= set(full["instructions"][0])

    await _age_all(db_session, ("instructions", "instruction_components"))
    empty = (await api_client.get("/api/sync/instructions", params={"since": SINCE_AFTER_OLD})).json()
    assert empty["instructions"] == [] and empty["instruction_components"] == []

    instruction_id = full["instructions"][0]["id"]
    await db_session.execute(
        update(Instruction).where(Instruction.id == instruction_id).values(deleted_at=func.now())
    )
    await db_session.commit()
    body = (await api_client.get("/api/sync/instructions", params={"since": empty["cursor"]})).json()
    assert [(i["id"], i["deleted_at"] is not None) for i in body["instructions"]] == [(instruction_id, True)]
    full = (await api_client.get("/api/sync/instructions")).json()
    assert instruction_id not in [i["id"] for i in full["instructions"]]
