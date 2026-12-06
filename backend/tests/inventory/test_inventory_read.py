"""Odczyt zapasu i `/inventory/buildable` na danych startowych (bez zapisu)."""

ME = {"X-User": "mrrooby"}


def _by_title(items: list[dict]) -> dict[str, dict]:
    return {i["title"]: i for i in items}


async def test_requires_x_user(api_client) -> None:
    for path in ("/api/inventory", "/api/inventory/buildable"):
        response = await api_client.get(path)
        assert response.status_code == 401
        assert "X-User" in response.json()["detail"]


async def test_my_inventory_includes_private_items(api_client) -> None:
    response = await api_client.get("/api/inventory", headers={"X-User": "salaan"})
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 4
    parts = {i["component"]["part_number"]: i for i in body["items"] if i["component"]}
    assert parts["PT2399"]["is_public"] is False
    devices = [i["device"]["model"] for i in body["items"] if i["device"]]
    assert devices == ["monotron"]


async def test_public_inventory_hides_private_items(api_client) -> None:
    response = await api_client.get("/api/users/salaan/inventory")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3
    assert all(i["is_public"] for i in body["items"])
    parts = {i["component"]["part_number"] for i in body["items"] if i["component"]}
    assert "PT2399" not in parts

    flipper = await api_client.get("/api/users/arcy_morderca/inventory", headers=ME)
    models = {i["device"]["model"] for i in flipper.json()["items"] if i["device"]}
    assert models == {"Mouse (RP2040)"}


async def test_public_inventory_unknown_user(api_client) -> None:
    response = await api_client.get("/api/users/nikt_taki/inventory")
    assert response.status_code == 404


async def test_inventory_items_include_faults(api_client) -> None:
    response = await api_client.get("/api/users/samara_morgaan/inventory")
    archer = next(i for i in response.json()["items"] if i["device"] and i["device"]["model"] == "Archer C7 v2")
    assert len(archer["faults"]) == 1
    assert "5 GHz" in archer["faults"][0]["description"]
    assert archer["faults"][0]["component_id"] is not None


async def test_paging(api_client) -> None:
    response = await api_client.get("/api/inventory", headers=ME, params={"limit": 2, "offset": 1})
    body = response.json()
    assert body["total"] == 5
    assert body["limit"] == 2 and body["offset"] == 1
    assert len(body["items"]) == 2


async def test_buildable_loose_components(api_client) -> None:
    response = await api_client.get("/api/inventory/buildable", headers=ME)
    assert response.status_code == 200
    body = response.json()
    items = _by_title(body["items"])
    assert body["total"] == len(body["items"]) == 3
    assert items["Migacz LED na NE555"] == {
        "instruction_id": items["Migacz LED na NE555"]["instruction_id"],
        "title": "Migacz LED na NE555",
        "required_count": 1,
        "owned_count": 1,
        "percent": 100,
    }
    assert (items["Regulowany zasilacz laboratoryjny na LM317"]["owned_count"], items["Regulowany zasilacz laboratoryjny na LM317"]["required_count"]) == (1, 2)
    assert items["Stacja pogodowa Wi-Fi na ESP32"]["percent"] == 33
    # Posortowane od najwyższego udziału.
    percents = [i["percent"] for i in body["items"]]
    assert percents == sorted(percents, reverse=True)
    assert body["items"][0]["title"] == "Migacz LED na NE555"


async def test_buildable_counts_components_inside_devices(api_client) -> None:
    # arcy_morderca ma RP2040 tylko w myszce (urządzenie), nie luzem.
    response = await api_client.get("/api/inventory/buildable", headers={"X-User": "arcy_morderca"})
    items = _by_title(response.json()["items"])
    makropad = items["Makropad USB na RP2040"]
    assert (makropad["owned_count"], makropad["required_count"]) == (1, 2)


async def test_buildable_requires_full_quantity(api_client) -> None:
    # awrness ma Tube Screamera: NJM4558 x1 i 1N4148 x1, a instrukcja wymaga 1N4148 x2.
    response = await api_client.get("/api/inventory/buildable", headers={"X-User": "awrness"})
    items = _by_title(response.json()["items"])
    przester = items["Przester gitarowy w stylu Tube Screamera"]
    assert (przester["owned_count"], przester["required_count"]) == (1, 2)
    assert przester["percent"] == 50
    wzmacniacz = items["Wzmacniacz audio z TDA2030A z głośników komputerowych"]
    assert (wzmacniacz["owned_count"], wzmacniacz["required_count"]) == (1, 2)


async def test_buildable_uses_own_private_items(api_client) -> None:
    # PT2399 salaan jest prywatny, ale do własnych obliczeń się liczy.
    response = await api_client.get("/api/inventory/buildable", headers={"X-User": "salaan"})
    items = _by_title(response.json()["items"])
    echo = items["Echo (delay) na PT2399"]
    assert (echo["owned_count"], echo["required_count"]) == (2, 3)
    assert items["Wzmacniacz słuchawkowy CMoy"]["percent"] == 100


async def test_my_inventory_filters_kind_group_category_q(api_client) -> None:
    devs = await api_client.get("/api/inventory", headers={"X-User": "salaan"}, params={"kind": "device"})
    assert devs.status_code == 200
    assert devs.json()["total"] == 1
    assert all(i["device"] is not None for i in devs.json()["items"])

    comps = await api_client.get("/api/inventory", headers={"X-User": "salaan"}, params={"kind": "component"})
    assert comps.status_code == 200
    assert comps.json()["total"] == 3
    assert all(i["component"] is not None for i in comps.json()["items"])

    searched = await api_client.get("/api/inventory", headers={"X-User": "salaan"}, params={"q": "PT2399"})
    assert searched.status_code == 200
    assert searched.json()["total"] == 1
    assert searched.json()["items"][0]["component"]["part_number"] == "PT2399"

    grouped = await api_client.get(
        "/api/inventory", headers={"X-User": "salaan"}, params={"kind": "device", "group": "Audio i muzyka"}
    )
    assert grouped.status_code == 200
    assert grouped.json()["total"] == 1
