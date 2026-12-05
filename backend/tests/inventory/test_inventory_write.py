"""Zapis do zapasu, usterki i wpływ zmian na `/inventory/buildable`."""

from sqlalchemy import select

from app.core.models import Component, Device, Fault, InventoryItem, Listing, User

ME = {"X-User": "mrrooby"}
OTHER = {"X-User": "harry"}


async def _component_id(db_session, part_number: str) -> int:
    return await db_session.scalar(select(Component.id).where(Component.part_number == part_number))


async def _device_id(db_session, model: str) -> int:
    return await db_session.scalar(select(Device.id).where(Device.model == model))


async def _add(api_client, headers, **body) -> dict:
    response = await api_client.post("/api/inventory", headers=headers, json=body)
    assert response.status_code == 201, response.text
    return response.json()


async def test_write_requires_x_user(api_client) -> None:
    assert (await api_client.post("/api/inventory", json={"component_id": 1})).status_code == 401
    assert (await api_client.patch("/api/inventory/1", json={"quantity": 2})).status_code == 401
    assert (await api_client.delete("/api/inventory/1")).status_code == 401
    assert (await api_client.post("/api/inventory/1/faults", json={"description": "x"})).status_code == 401
    assert (await api_client.delete("/api/faults/1")).status_code == 401


async def test_unknown_user_is_404(api_client) -> None:
    response = await api_client.get("/api/inventory", headers={"X-User": "nikt_taki"})
    assert response.status_code == 404


async def test_create_component_item(api_client, db_session) -> None:
    lm386 = await _component_id(db_session, "LM386")
    item = await _add(api_client, ME, component_id=lm386, quantity=3, is_public=False)
    assert item["component"]["id"] == lm386
    assert item["component"]["part_number"] == "LM386"
    assert item["device"] is None
    assert item["quantity"] == 3
    assert item["is_public"] is False
    assert item["faults"] == []

    # Prywatna pozycja nie wycieka w publicznym zapasie.
    public = await api_client.get("/api/users/mrrooby/inventory")
    assert item["id"] not in {i["id"] for i in public.json()["items"]}
    mine = await api_client.get("/api/inventory", headers=ME)
    assert item["id"] in {i["id"] for i in mine.json()["items"]}


async def test_create_validation(api_client, db_session) -> None:
    lm386 = await _component_id(db_session, "LM386")
    pinecil = await _device_id(db_session, "Pinecil V2")
    both = await api_client.post("/api/inventory", headers=ME, json={"component_id": lm386, "device_id": pinecil})
    assert both.status_code == 422
    assert "component_id" in both.json()["detail"]
    neither = await api_client.post("/api/inventory", headers=ME, json={"quantity": 1})
    assert neither.status_code == 422
    zero = await api_client.post("/api/inventory", headers=ME, json={"component_id": lm386, "quantity": 0})
    assert zero.status_code == 422
    missing = await api_client.post("/api/inventory", headers=ME, json={"component_id": 999_999})
    assert missing.status_code == 404
    missing_device = await api_client.post("/api/inventory", headers=ME, json={"device_id": 999_999})
    assert missing_device.status_code == 404


async def test_update_and_delete_only_owner(api_client, db_session) -> None:
    bd139 = await _component_id(db_session, "BD139")
    item = await _add(api_client, ME, component_id=bd139)

    forbidden = await api_client.patch(f"/api/inventory/{item['id']}", headers=OTHER, json={"quantity": 5})
    assert forbidden.status_code == 403
    assert (await api_client.delete(f"/api/inventory/{item['id']}", headers=OTHER)).status_code == 403

    updated = await api_client.patch(
        f"/api/inventory/{item['id']}", headers=ME, json={"quantity": 7, "is_public": False}
    )
    assert updated.status_code == 200
    assert updated.json()["quantity"] == 7
    assert updated.json()["is_public"] is False

    assert (await api_client.patch("/api/inventory/999999", headers=ME, json={"quantity": 1})).status_code == 404
    assert (await api_client.delete(f"/api/inventory/{item['id']}", headers=ME)).status_code == 204
    assert (await api_client.delete(f"/api/inventory/{item['id']}", headers=ME)).status_code == 404


async def test_faults_on_inventory_item(api_client, db_session) -> None:
    pinecil = await _device_id(db_session, "Pinecil V2")
    bl706 = await _component_id(db_session, "BL706")
    item = await _add(api_client, ME, device_id=pinecil)
    url = f"/api/inventory/{item['id']}/faults"

    assert (await api_client.post(url, headers=OTHER, json={"description": "cudza"})).status_code == 403
    assert (await api_client.post(url, headers=ME, json={"description": ""})).status_code == 422
    assert (
        await api_client.post(url, headers=ME, json={"description": "x", "component_id": 999_999})
    ).status_code == 404

    created = await api_client.post(url, headers=ME, json={"description": "Nie grzeje", "component_id": bl706})
    assert created.status_code == 201
    fault = created.json()
    assert fault["inventory_item_id"] == item["id"]
    assert fault["component_id"] == bl706

    mine = await api_client.get("/api/inventory", headers=ME)
    listed = next(i for i in mine.json()["items"] if i["id"] == item["id"])
    assert [f["id"] for f in listed["faults"]] == [fault["id"]]

    assert (await api_client.delete(f"/api/faults/{fault['id']}", headers=OTHER)).status_code == 403
    assert (await api_client.delete(f"/api/faults/{fault['id']}", headers=ME)).status_code == 204
    assert (await api_client.delete(f"/api/faults/{fault['id']}", headers=ME)).status_code == 404

    # Usunięcie pozycji usuwa jej usterki (ON DELETE CASCADE).
    second = await api_client.post(url, headers=ME, json={"description": "Luźny kabel"})
    assert (await api_client.delete(f"/api/inventory/{item['id']}", headers=ME)).status_code == 204
    assert second.status_code == 201
    await db_session.rollback()  # nowy snapshot po zapisie przez API
    assert await db_session.get(Fault, second.json()["id"]) is None
    assert await db_session.get(Fault, created.json()["id"]) is None


async def test_delete_listing_fault_only_listing_owner(api_client, db_session) -> None:
    fault_id = await db_session.scalar(
        select(Fault.id)
        .join(Listing, Listing.id == Fault.listing_id)
        .where(Listing.title == "Fairphone 4 – uszkodzony")
    )
    assert fault_id is not None
    assert (await api_client.delete(f"/api/faults/{fault_id}", headers=ME)).status_code == 403
    response = await api_client.delete(f"/api/faults/{fault_id}", headers={"X-User": "samara_morgaan"})
    assert response.status_code == 204


async def test_adding_items_changes_buildable(api_client, db_session) -> None:
    # harry nie ma nic do ładowarki; po dodaniu obu komponentów (jeden prywatny) ma 100%.
    headers = {"X-User": "harry"}
    before = await api_client.get("/api/inventory/buildable", headers=headers)
    titles = {i["title"] for i in before.json()["items"]}
    assert "Ładowarka ogniwa 18650 z modułów powerbanka" not in titles

    tp4056 = await _component_id(db_session, "TP4056")
    dw01a = await _component_id(db_session, "DW01A")
    await _add(api_client, headers, component_id=tp4056)
    await _add(api_client, headers, component_id=dw01a, is_public=False)

    after = await api_client.get("/api/inventory/buildable", headers=headers)
    first = after.json()["items"][0]
    assert first["title"] == "Ładowarka ogniwa 18650 z modułów powerbanka"
    assert first["percent"] == 100


async def test_device_quantity_multiplies_components(api_client, db_session) -> None:
    # Tube Screamer ma 1x 1N4148; dwa egzemplarze pokrywają wymagane 2x 1N4148.
    awrness = {"X-User": "awrness"}
    user_id = await db_session.scalar(select(User.id).where(User.username == "awrness"))
    item_id = await db_session.scalar(
        select(InventoryItem.id)
        .join(Device, Device.id == InventoryItem.device_id)
        .where(InventoryItem.user_id == user_id, Device.model == "Tube Screamer TS808")
    )
    response = await api_client.patch(f"/api/inventory/{item_id}", headers=awrness, json={"quantity": 2})
    assert response.status_code == 200
    buildable = await api_client.get("/api/inventory/buildable", headers=awrness)
    przester = next(i for i in buildable.json()["items"] if i["title"].startswith("Przester"))
    assert przester["percent"] == 100
