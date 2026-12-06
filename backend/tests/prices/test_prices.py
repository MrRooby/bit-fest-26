"""Testy modułu `prices`: endpoint wyceny i przeliczanie median (`recompute_prices`) na MariaDB."""

from datetime import timedelta
from decimal import Decimal

import httpx
import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import (
    Component,
    Device,
    DeviceComponent,
    InventoryItem,
    Listing,
    PriceStat,
    User,
)
from app.modules.prices import service
from app.modules.prices.service import recompute_prices


async def _user_ids(db: AsyncSession) -> dict[str, int]:
    rows = await db.execute(select(User.username, User.id))
    return dict(rows.all())


async def _new_component(db: AsyncSession, part: str, owner: int) -> int:
    comp = Component(part_number=part, name=f"Test {part}", created_by=owner)
    db.add(comp)
    await db.flush()
    return comp.id


async def _stats(db: AsyncSession, item_type: str, item_id: int) -> dict[str, tuple]:
    await db.rollback()  # nowa transakcja: widać zmiany zatwierdzone gdzie indziej
    rows = await db.scalars(
        select(PriceStat).where(PriceStat.item_type == item_type, PriceStat.item_id == item_id)
    )
    return {r.period: (r.median_price, r.sales_count) for r in rows}


async def test_price_endpoint_supply_and_demand(
    api_client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    users = await _user_ids(db_session)
    comp_id = await _new_component(db_session, "TEST-SUPPLY", users["mrrooby"])
    device = Device(manufacturer="Test", model="Z komponentem", created_by=users["mrrooby"])
    db_session.add(device)
    await db_session.flush()
    db_session.add(DeviceComponent(device_id=device.id, component_id=comp_id))
    db_session.add_all([
        # Publiczny zapas: mrrooby (luzem, dwa wiersze liczone raz) i harry (w urządzeniu).
        InventoryItem(user_id=users["mrrooby"], component_id=comp_id, quantity=2),
        InventoryItem(user_id=users["mrrooby"], device_id=device.id, quantity=1),
        InventoryItem(user_id=users["harry"], device_id=device.id, quantity=1),
        # Prywatny zapas się nie liczy.
        InventoryItem(user_id=users["salaan"], component_id=comp_id, quantity=1, is_public=False),
    ])
    for type_, active in (("give", True), ("sell", True), ("trade", True), ("sell", False),
                          ("seek", True), ("seek", True), ("seek", False)):
        db_session.add(Listing(user_id=users["awrness"], type=type_, title="t",
                               component_id=comp_id, is_active=active))
    await db_session.commit()

    response = await api_client.get(f"/api/prices/component/{comp_id}")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["supply"] == {"inventory_users": 2, "listings": 3}
    assert body["demand"] == {"listings": 2}
    assert body["medians"] == {"week": None, "month": None, "all": None}

    dev = (await api_client.get(f"/api/prices/device/{device.id}")).json()
    assert dev["supply"] == {"inventory_users": 2, "listings": 0}


async def test_price_endpoint_reads_price_stats(
    api_client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    monotron = await db_session.scalar(select(Device.id).where(Device.model == "monotron"))
    body = (await api_client.get(f"/api/prices/device/{monotron}")).json()
    # Dane startowe: monotron sprzedany 3 dni temu za 170.
    assert body["medians"]["week"]["median_price"] == 170.0
    assert body["medians"]["all"]["sales_count"] == 1


async def test_price_endpoint_errors(api_client: httpx.AsyncClient) -> None:
    assert (await api_client.get("/api/prices/component/999999")).status_code == 404
    assert (await api_client.get("/api/prices/listing/1")).status_code == 422


async def test_recompute_week_month_all(db_session: AsyncSession) -> None:
    users = await _user_ids(db_session)
    comp_id = await _new_component(db_session, "TEST-MEDIAN", users["mrrooby"])
    now = await db_session.scalar(select(func.now()))
    sales = [(2, "10"), (2, "20"), (2, "30"), (20, "100"), (20, "200"), (100, "1000"), (100, "2000")]
    for days, price in sales:
        db_session.add(Listing(
            user_id=users["harry"], type="sell", title="t", component_id=comp_id, is_active=False,
            sold_price=Decimal(price), buyer_id=users["salaan"], sold_at=now - timedelta(days=days),
        ))
    # Aktywne ogłoszenie z ceną nie jest sprzedażą.
    db_session.add(Listing(user_id=users["harry"], type="sell", title="t", component_id=comp_id,
                           price=Decimal("99999")))
    await db_session.commit()

    count = await recompute_prices(db_session, batch_size=3, now=now)
    assert count >= 1

    stats = await _stats(db_session, "component", comp_id)
    assert stats == {
        "week": (Decimal("20.00"), 3),
        "month": (Decimal("30.00"), 5),
        "all": (Decimal("100.00"), 7),
    }


async def test_recompute_free_giveaways_lower_median(db_session: AsyncSession) -> None:
    users = await _user_ids(db_session)
    comp_id = await _new_component(db_session, "TEST-GIVE", users["mrrooby"])
    now = await db_session.scalar(select(func.now()))
    for price in ("30", "40"):
        db_session.add(Listing(
            user_id=users["harry"], type="sell", title="t", component_id=comp_id, is_active=False,
            sold_price=Decimal(price), buyer_id=users["salaan"], sold_at=now - timedelta(days=1),
        ))
    # Trzy oddania za darmo (give zamknięte z ceną 0) ściągają medianę w dół.
    for _ in range(3):
        db_session.add(Listing(
            user_id=users["awrness"], type="give", title="t", component_id=comp_id, is_active=False,
            sold_price=Decimal("0"), buyer_id=users["salaan"], sold_at=now - timedelta(days=1),
        ))
    await db_session.commit()

    await recompute_prices(db_session, now=now)
    stats = await _stats(db_session, "component", comp_id)
    assert stats["week"] == (Decimal("0.00"), 5)


async def test_recompute_even_count_and_stale_rows(db_session: AsyncSession) -> None:
    monotron = await db_session.scalar(select(Device.id).where(Device.model == "monotron"))
    users = await _user_ids(db_session)
    now = await db_session.scalar(select(func.now()))
    db_session.add(Listing(
        user_id=users["salaan"], type="sell", title="t", device_id=monotron, is_active=False,
        sold_price=Decimal("181.00"), buyer_id=users["harry"], sold_at=now - timedelta(days=60),
    ))
    await db_session.commit()

    # Za 10 dni sprzedaż sprzed 3 dni wypada z tygodnia: wiersz nadpisany na NULL / 0.
    await recompute_prices(db_session, now=now + timedelta(days=10))
    stats = await _stats(db_session, "device", monotron)
    assert stats["week"] == (None, 0)
    assert stats["month"] == (Decimal("170.00"), 1)
    # Parzysta liczba sprzedaży: średnia dwóch środkowych.
    assert stats["all"] == (Decimal("175.50"), 2)


async def test_recompute_batches_with_pauses(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    pauses: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        pauses.append(seconds)

    monkeypatch.setattr(service.asyncio, "sleep", fake_sleep)
    count = await recompute_prices(db_session, batch_size=2, pause_seconds=1.5)
    batches = -(-count // 2)
    assert count > 2
    assert pauses == [1.5] * (batches - 1)

    rows = await db_session.scalar(select(func.count(PriceStat.id)))
    assert rows == count * 3


async def test_job_run_once_on_real_db(configured_db: str, db_session: AsyncSession) -> None:
    """Jedno przebieg zadania (bez pętli) przelicza mediany na bazie testowej."""
    from app.core.config import get_settings
    from app.modules.prices.jobs import run_once

    before = await db_session.scalar(select(func.max(PriceStat.computed_at)))
    await db_session.execute(PriceStat.__table__.update().values(computed_at=before - timedelta(days=1)))
    await db_session.commit()

    await run_once(get_settings())

    await db_session.rollback()
    oldest = await db_session.scalar(select(func.min(PriceStat.computed_at)))
    assert oldest >= before - timedelta(seconds=1)


async def test_price_history_lists_sales_oldest_first(
    api_client: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    users = await _user_ids(db_session)
    comp_id = await _new_component(db_session, "TEST-HISTORY", users["mrrooby"])
    now = await db_session.scalar(select(func.now()))
    db_session.add_all([
        Listing(user_id=users["harry"], type="sell", title="stara", component_id=comp_id, is_active=False,
                price=Decimal("30"), sold_price=Decimal("25"), sold_at=now - timedelta(days=40)),
        Listing(user_id=users["harry"], type="give", title="za darmo", component_id=comp_id, is_active=False,
                sold_price=Decimal("0"), sold_at=now - timedelta(days=2)),
        # Niesprzedane i aktywne się nie liczą.
        Listing(user_id=users["harry"], type="sell", title="aktywna", component_id=comp_id, price=Decimal("50")),
    ])
    await db_session.commit()

    body = (await api_client.get(f"/api/prices/component/{comp_id}/history")).json()
    assert [(s["price"], s["listing_type"]) for s in body["sales"]] == [(25.0, "sell"), (0.0, "give")]
    assert body["item_type"] == "component" and body["item_id"] == comp_id

    recent = (await api_client.get(f"/api/prices/component/{comp_id}/history", params={"days": 30})).json()
    assert [s["price"] for s in recent["sales"]] == [0.0]


async def test_price_history_unknown_item_is_404(api_client: httpx.AsyncClient) -> None:
    response = await api_client.get("/api/prices/device/999999/history")
    assert response.status_code == 404
