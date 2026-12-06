"""Testy API modułu `images`: limity uploadu, usuwanie EXIF, skalowanie, atrybucja, usuwanie."""

import os
from io import BytesIO

import pytest
from PIL import Image as PILImage
from sqlalchemy import select

from app.core.config import get_settings
from app.core.models import Component, Image, Listing, User

HARRY = {"X-User": "harry"}
SALAAN = {"X-User": "salaan"}

def _jpeg_with_exif(size=(64, 48)) -> bytes:
    exif = PILImage.Exif()
    exif[0x010F] = "AparatTestowy"  # Make
    exif[0x0131] = "TajnyProgram"  # Software
    buf = BytesIO()
    PILImage.new("RGB", size, (200, 30, 30)).save(buf, format="JPEG", exif=exif.tobytes())
    return buf.getvalue()


async def _component_id(db) -> int:
    return await db.scalar(select(Component.id).where(Component.deleted_at.is_(None)).order_by(Component.id).limit(1))


async def _upload(client, data: bytes, item_type: str, item_id: int, headers=HARRY, filename="a.jpg"):
    return await client.post(
        "/api/images",
        data={"item_type": item_type, "item_id": str(item_id)},
        files={"file": (filename, data, "image/jpeg")},
        headers=headers,
    )


async def test_upload_requires_user(api_client, db_session) -> None:
    response = await api_client.post(
        "/api/images",
        data={"item_type": "component", "item_id": str(await _component_id(db_session))},
        files={"file": ("a.jpg", _jpeg_with_exif(), "image/jpeg")},
    )
    assert response.status_code == 401


async def test_upload_strips_exif_and_serves_file(api_client, db_session) -> None:
    raw = _jpeg_with_exif()
    assert b"AparatTestowy" in raw
    component_id = await _component_id(db_session)

    response = await _upload(api_client, raw, "component", component_id)
    assert response.status_code == 201
    meta = response.json()
    assert meta["mime_type"] == "image/jpeg"
    assert meta["uploaded_by"] == "harry"
    assert meta["url"].startswith(f"/api/images/{meta['id']}?v=")

    file = await api_client.get(meta["url"])
    assert file.status_code == 200
    assert file.headers["content-type"] == "image/jpeg"
    assert "max-age" in file.headers["cache-control"]
    assert b"AparatTestowy" not in file.content and b"TajnyProgram" not in file.content
    with PILImage.open(BytesIO(file.content)) as stored:
        assert stored.format == "JPEG"
        assert len(stored.getexif()) == 0
    assert len(file.content) == meta["size_bytes"]

    cached = await api_client.get(meta["url"], headers={"If-None-Match": file.headers["etag"]})
    assert cached.status_code == 304

    # Adres z aktualną wersją jest niezmienny; bez wersji klient sprawdza plik po dobie.
    assert "immutable" in file.headers["cache-control"]
    plain = await api_client.get(f"/api/images/{meta['id']}")
    assert plain.status_code == 200
    assert "immutable" not in plain.headers["cache-control"]


async def test_upload_resizes_large_image(api_client, db_session) -> None:
    buf = BytesIO()
    PILImage.new("RGB", (3000, 1500), (10, 120, 200)).save(buf, format="PNG")
    response = await _upload(api_client, buf.getvalue(), "component", await _component_id(db_session), filename="a.png")
    assert response.status_code == 201
    file = await api_client.get(response.json()["url"])
    with PILImage.open(BytesIO(file.content)) as stored:
        assert max(stored.size) == get_settings().image_max_px
        assert stored.format == "JPEG"


async def test_upload_rejects_non_image(api_client, db_session) -> None:
    response = await _upload(api_client, b"%PDF-1.4 to nie jest obraz", "component", await _component_id(db_session))
    assert response.status_code == 415
    assert (await _upload(api_client, b"", "component", await _component_id(db_session))).status_code == 415


async def test_upload_rejects_too_large(api_client, db_session, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("IMAGE_MAX_UPLOAD_MB", "1")
    get_settings.cache_clear()
    response = await _upload(api_client, os.urandom(1024 * 1024 + 10), "component", await _component_id(db_session))
    assert response.status_code == 413


async def test_upload_target_must_exist(api_client) -> None:
    assert (await _upload(api_client, _jpeg_with_exif(), "device", 999_999)).status_code == 404
    assert (await _upload(api_client, _jpeg_with_exif(), "instruction", 999_999)).status_code == 404
    assert (await _upload(api_client, _jpeg_with_exif(), "forum", 1)).status_code == 422


async def test_list_shows_attribution_without_binary(api_client, db_session) -> None:
    listing_id = await db_session.scalar(select(Listing.id).where(Listing.title == "Korg monotron"))
    system_id = await db_session.scalar(select(User.id).where(User.username == "system"))
    db_session.add(
        Image(
            item_type="listing", item_id=listing_id, data=_jpeg_with_exif(), mime_type="image/jpeg",
            author="Jan Fotograf", license="CC BY-SA 4.0", source_url="https://commons.wikimedia.org/x",
            uploaded_by=system_id,
        )
    )
    await db_session.commit()
    assert (await _upload(api_client, _jpeg_with_exif(), "listing", listing_id, headers=SALAAN)).status_code == 201

    response = await api_client.get("/api/images", params={"item_type": "listing", "item_id": listing_id})
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    first = body["items"][0]
    assert first["author"] == "Jan Fotograf"
    assert first["license"] == "CC BY-SA 4.0"
    assert first["source_url"] == "https://commons.wikimedia.org/x"
    assert first["uploaded_by"] == "system"
    assert "data" not in first
    assert body["items"][1]["author"] is None

    detail = (await api_client.get(f"/api/listings/{listing_id}")).json()
    assert [img["url"] for img in detail["images"]] == [img["url"] for img in body["items"]]

    assert (await api_client.get("/api/images", params={"item_type": "listing"})).status_code == 422


async def test_delete_only_by_uploader_and_soft(api_client, db_session) -> None:
    meta = (await _upload(api_client, _jpeg_with_exif(), "component", await _component_id(db_session))).json()
    url = meta["url"]

    assert (await api_client.delete(url)).status_code == 401
    assert (await api_client.delete(url, headers=SALAAN)).status_code == 403
    assert (await api_client.delete(url, headers=HARRY)).status_code == 204

    assert (await api_client.get(url)).status_code == 404
    assert (await api_client.delete(url, headers=HARRY)).status_code == 404
    listed = (await api_client.get("/api/images", params={"item_type": "component", "item_id": meta["item_id"]})).json()
    assert meta["id"] not in {item["id"] for item in listed["items"]}

    await db_session.commit()
    row = await db_session.scalar(select(Image).where(Image.id == meta["id"]))
    assert row is not None and row.deleted_at is not None


async def test_user_avatar_only_own_and_latest_in_profiles(api_client, db_session) -> None:
    ids = dict((await db_session.execute(select(User.username, User.id))).all())
    # Cudzego zdjęcia profilowego wgrać nie można.
    other = await _upload(api_client, _jpeg_with_exif(), "user", ids["mrrooby"], headers=HARRY)
    assert other.status_code == 403
    missing = await _upload(api_client, _jpeg_with_exif(), "user", 999999, headers=HARRY)
    assert missing.status_code == 404

    first = await _upload(api_client, _jpeg_with_exif(), "user", ids["harry"], headers=HARRY)
    assert first.status_code == 201, first.text
    second = await _upload(api_client, _jpeg_with_exif((80, 60)), "user", ids["harry"], headers=HARRY)
    assert second.status_code == 201, second.text
    latest = second.json()["url"]

    me = (await api_client.get("/api/users/me", headers=HARRY)).json()
    assert me["avatar_url"] == latest
    profile = (await api_client.get("/api/users/harry")).json()
    assert profile["avatar_url"] == latest
    users = {u["username"]: u for u in (await api_client.get("/api/users", params={"limit": 200})).json()["items"]}
    assert users["harry"]["avatar_url"] == latest
    assert users["salaan"]["avatar_url"] is None
    board = {u["username"]: u for u in (await api_client.get("/api/leaderboard")).json()["items"]}
    assert board["harry"]["avatar_url"] == latest

    photo = await api_client.get(latest)
    assert photo.status_code == 200 and photo.headers["content-type"] == "image/jpeg"
