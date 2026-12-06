"""Stan wznawialny w SQLite: cache API, obrazy, wyniki per element."""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS api_cache (key TEXT PRIMARY KEY, fetched_at REAL, body TEXT);
CREATE TABLE IF NOT EXISTS images_cache (image_url TEXT PRIMARY KEY, sha256 TEXT, dhash TEXT, jpeg BLOB);
CREATE TABLE IF NOT EXISTS items (
  item_type TEXT, item_id INTEGER, label TEXT, status TEXT, score INTEGER, source TEXT,
  title TEXT, source_url TEXT, image_url TEXT, author TEXT, license TEXT,
  sha256 TEXT, dhash TEXT, match_json TEXT, detail_json TEXT, updated_at REAL,
  PRIMARY KEY (item_type, item_id));
"""


def _locked(fn):
    def wrapper(self, *a, **kw):
        with self.lock:
            return fn(self, *a, **kw)
    wrapper.__name__ = fn.__name__
    wrapper.__doc__ = fn.__doc__
    return wrapper


class Store:
    def __init__(self, path: str | Path = ".cache/photo_harvester.sqlite", ttl: float = 7 * 86400):
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(path), check_same_thread=False)
        self.lock = threading.RLock()
        self.db.executescript(SCHEMA)
        self.ttl = ttl

    @_locked
    def cache_get(self, key: str):
        r = self.db.execute("SELECT fetched_at, body FROM api_cache WHERE key=?", (key,)).fetchone()
        if r and time.time() - r[0] < self.ttl:
            return json.loads(r[1])
        return None

    @_locked
    def cache_put(self, key: str, value) -> None:
        self.db.execute("INSERT OR REPLACE INTO api_cache VALUES (?,?,?)", (key, time.time(), json.dumps(value)))
        self.db.commit()

    @_locked
    def image_get(self, url: str):
        return self.db.execute("SELECT sha256, dhash, jpeg FROM images_cache WHERE image_url=?", (url,)).fetchone()

    @_locked
    def image_put(self, url: str, sha: str, dh: int, jpeg: bytes) -> None:
        self.db.execute("INSERT OR REPLACE INTO images_cache VALUES (?,?,?,?)", (url, sha, str(dh), jpeg))
        self.db.commit()

    @_locked
    def item_status(self, item_type: str, item_id: int) -> str | None:
        r = self.db.execute("SELECT status FROM items WHERE item_type=? AND item_id=?", (item_type, item_id)).fetchone()
        return r[0] if r else None

    @_locked
    def item_put(self, item_type: str, item_id: int, label: str, status: str, **kw) -> None:
        self.db.execute(
            "INSERT OR REPLACE INTO items VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (item_type, item_id, label, status, kw.get("score"), kw.get("source"), kw.get("title"),
             kw.get("source_url"), kw.get("image_url"), kw.get("author"), kw.get("license"),
             kw.get("sha256"), kw.get("dhash"), json.dumps(kw.get("match") or {}),
             json.dumps(kw.get("detail") or {}, ensure_ascii=False), time.time()))
        self.db.commit()

    @_locked
    def found(self) -> list[sqlite3.Row]:
        cur = self.db.execute(
            "SELECT i.item_type,i.item_id,i.label,i.score,i.source,i.title,i.source_url,i.author,i.license,"
            "i.match_json,c.jpeg FROM items i JOIN images_cache c ON c.image_url=i.image_url "
            "WHERE i.status='found' ORDER BY i.item_type,i.item_id")
        return cur.fetchall()

    @_locked
    def all_items(self):
        return self.db.execute("SELECT item_type,item_id,label,status,score,source,title,source_url,author,license,detail_json FROM items").fetchall()

    @_locked
    def dhashes(self):
        return [(r[0], int(r[1])) for r in self.db.execute(
            "SELECT item_id||':'||item_type, dhash FROM items WHERE status='found' AND dhash IS NOT NULL")]
