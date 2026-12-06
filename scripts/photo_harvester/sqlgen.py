"""Generator idempotentnego SQL w formacie db/seed_photos.sql."""
from __future__ import annotations

HEADER = """-- Zdjęcia podzespołów z Wikimedia Commons / Openverse (wolne licencje), z atrybucją.
-- Wygenerowane przez scripts/fetch_component_photos.py. Ponowne uruchomienie nie dubluje zdjęć.
SET NAMES utf8mb4;
START TRANSACTION;
SET @sys = (SELECT id FROM users WHERE username = 'system');
"""


ILLUSTRATION_AUTHOR = "Bimity (ilustracja)"
ILLUSTRATION_LICENSE = "CC0"


def q(s: str) -> str:
    return "'" + (s or "").replace("\\", "\\\\").replace("'", "''").replace("\n", " ").replace("\r", " ") + "'"


def insert_stmt(item_type: str, match: dict[str, str], jpeg: bytes, source_url: str,
                author: str, license_: str) -> str:
    table = {"component": "components", "device": "devices"}[item_type]
    where = " AND ".join(f"c.{k} = {q(v)}" for k, v in match.items())
    return (
        "INSERT INTO images (item_type, item_id, data, mime_type, source_url, author, license, uploaded_by) "
        f"SELECT {q(item_type)}, c.id, X'{jpeg.hex()}', 'image/jpeg', {q(source_url)}, {q(author)}, {q(license_)}, @sys "
        f"FROM {table} c WHERE {where} "
        f"AND NOT EXISTS (SELECT 1 FROM images i WHERE i.item_type = {q(item_type)} AND i.item_id = c.id AND i.deleted_at IS NULL);"
    )


def retire_illustration_stmt(item_type: str, match: dict[str, str]) -> str:
    """Wycofuje (soft delete) wygenerowaną ilustrację elementu, zanim wstawimy prawdziwe zdjęcie."""
    table = {"component": "components", "device": "devices"}[item_type]
    where = " AND ".join(f"c.{k} = {q(v)}" for k, v in match.items())
    return (f"UPDATE images i JOIN {table} c ON i.item_id = c.id SET i.deleted_at = NOW() "
            f"WHERE i.item_type = {q(item_type)} AND i.deleted_at IS NULL AND i.author = {q(ILLUSTRATION_AUTHOR)} "
            f"AND {where};")


def build_sql(entries: list[dict]) -> str:
    """entries: item_type, match, jpeg, source_url, author, license."""
    for e in entries:
        for f in ("source_url", "author", "license"):
            if not e.get(f):
                raise ValueError(f"pusty {f} dla {e['match']}")
        if not e["jpeg"].startswith(b"\xff\xd8\xff"):
            raise ValueError(f"nie-JPEG dla {e['match']}")
    body = "\n".join(
        retire_illustration_stmt(e["item_type"], e["match"]) + "\n" +
        insert_stmt(e["item_type"], e["match"], e["jpeg"], e["source_url"], e["author"], e["license"])
        for e in entries)
    return HEADER + body + ("\n" if body else "") + "COMMIT;\n"
