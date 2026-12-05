"""Test dymny rdzenia: aplikacja startuje na bazie testowej, modele zgadzają się ze schematem."""

from sqlalchemy import func, select

from app.core import models
from app.core.points import award, level_for, vote_weight_for


async def test_server_info(api_client) -> None:
    response = await api_client.get("/api/server")
    assert response.status_code == 200
    assert set(response.json()) == {"name", "version"}


async def test_models_read_every_table(db_session) -> None:
    for model in (
        models.User, models.Component, models.Device, models.DeviceTradeName, models.DeviceEan,
        models.DeviceComponent, models.Instruction, models.InstructionComponent,
        models.InventoryItem, models.Listing, models.Fault, models.ForumThread, models.ForumPost,
        models.PointEvent, models.PriceStat, models.ContentVote, models.Image, models.Message,
    ):
        await db_session.execute(select(model).limit(1))
    assert await db_session.scalar(select(func.count()).select_from(models.Device)) == 50


async def test_award_adds_event_and_points(db_session) -> None:
    user = await db_session.scalar(select(models.User).where(models.User.username == "mrrooby"))
    before = user.points
    gained = await award(db_session, user.id, "device_added", ref_id=1)
    await db_session.commit()
    await db_session.refresh(user)
    assert gained == 15
    assert user.points == before + 15


def test_levels_and_vote_weight_cap() -> None:
    assert level_for(0) == 1
    assert level_for(99) == 1
    assert level_for(100) == 2
    assert vote_weight_for(0) == 1
    assert vote_weight_for(10_000) == 5
