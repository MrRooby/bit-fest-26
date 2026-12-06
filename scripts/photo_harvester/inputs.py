"""Pobieranie listy elementów z API projektu, z priorytetyzacją."""
from __future__ import annotations

from dataclasses import dataclass, field

from .http import HttpClient


@dataclass
class Item:
    item_type: str
    item_id: int
    part_number: str          # dla device: model
    name: str = ""
    manufacturer: str = ""
    category: str = ""
    priority: int = 9
    match: dict = field(default_factory=dict)

    @property
    def label(self) -> str:
        return f"{self.manufacturer} {self.part_number}".strip() if self.item_type == "device" else self.part_number


def _page(http: HttpClient, base: str, path: str, headers=None):
    off = 0
    while True:
        d = http.get(f"{base}{path}", params={"limit": 100, "offset": off}, headers=headers).json()
        yield from d["items"]
        off += 100
        if off >= d["total"]:
            return


def _component(c: dict, prio: int) -> Item:
    return Item("component", c.get("id") or c.get("component_id"), c["part_number"], c.get("name", ""),
                c.get("manufacturer") or "", c.get("category") or "", prio, {"part_number": c["part_number"]})


def load_items(http: HttpClient, api_url: str, item_type: str = "component", priority: bool = True,
               users: list[str] | None = None, want: int | None = None) -> list[Item]:
    base = api_url.rstrip("/") + "/api"
    items: dict[int, Item] = {}

    def add(it: Item):
        if it.item_id not in items or it.priority < items[it.item_id].priority:
            items[it.item_id] = it

    if item_type == "device":
        for d in _page(http, base, "/devices"):
            add(Item("device", d["id"], d["model"], "", d["manufacturer"], d.get("category") or "", 1,
                     {"manufacturer": d["manufacturer"], "model": d["model"]}))
    else:
        if priority:
            for d in _page(http, base, "/devices"):
                for c in http.get(f"{base}/devices/{d['id']}").json().get("components", []):
                    add(_component(c, 1))
            for ins in _page(http, base, "/instructions"):
                for c in http.get(f"{base}/instructions/{ins['id']}").json().get("components", []):
                    add(_component(c, 2))
            for l in _page(http, base, "/listings"):
                if l.get("component_id"):
                    add(_component(http.get(f"{base}/components/{l['component_id']}").json(), 3))
            if users and users == ["all"]:
                users = [u["username"] for u in _page(http, base, "/users")]
            for nick in users or []:
                for inv in _page(http, base, "/inventory", {"X-User": nick}):
                    comp = inv.get("component")
                    if comp:
                        add(_component(http.get(f"{base}/components/{comp['id']}").json(), 4))
        for c in _page(http, base, "/components"):
            add(_component(c, 5))
            if want is not None and len(items) >= want:
                break
    return sorted(items.values(), key=lambda i: (i.priority, i.item_id))


def has_image(http: HttpClient, api_url: str, item: Item) -> bool:
    """Czy element ma już prawdziwe zdjęcie. Wygenerowane ilustracje nie liczą się (zdjęcie je podmienia)."""
    from .sqlgen import ILLUSTRATION_AUTHOR
    d = http.get(f"{api_url.rstrip('/')}/api/images",
                 params={"item_type": item.item_type, "item_id": item.item_id, "limit": 50}).json()
    return any((i.get("author") or "") != ILLUSTRATION_AUTHOR for i in d.get("items", []))
