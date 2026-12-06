"""Logika modułu `notifications`: powiadomienia liczone na bieżąco z istniejących tabel (bez własnej tabeli).

Trzy rodzaje:
- `message`: nieprzeczytane wiadomości do mnie, zgrupowane per rozmowa (ogłoszenie + nadawca),
  niezależnie od `since` (znikają po otwarciu rozmowy);
- `price`: nowa mediana ceny (okres `all`) przedmiotu z mojego zapasu lub moich aktywnych ogłoszeń,
  gdy weszła do niej sprzedaż z `sold_at` po `since`. `price_stats` nie trzyma historii, więc bez
  kierunku zmiany;
- `listing`: nowe aktywne ogłoszenie innej osoby (`give`/`sell`/`trade`) z przedmiotem z mojego
  aktywnego `seek`, utworzone po `since`.
"""

from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.models import Component, Device, InventoryItem, Listing, Message, PriceStat, User
from app.core.pagination import PageParams
from app.modules.notifications.schemas import NotificationOut, NotificationPage

DEFAULT_SINCE_DAYS = 7
SUPPLY_TYPES = ("give", "sell", "trade")
_VERBS = {"give": "oddaje", "sell": "sprzedaje", "trade": "wymienia"}


def _naive(value: datetime | None) -> datetime | None:
    """Strefa czasowa jest pomijana (kolumny DATETIME bez strefy, jak w `sync`)."""
    return value.replace(tzinfo=None) if value is not None and value.tzinfo else value


def _money(value: Decimal | float) -> str:
    return f"{float(value):.2f}".replace(".", ",") + " zł"


def _new_messages(count: int) -> str:
    """„2 nowe wiadomości”, „5 nowych wiadomości” (polska odmiana)."""
    few = count % 10 in (2, 3, 4) and count % 100 not in (12, 13, 14)
    return f"{count} {'nowe' if few else 'nowych'} wiadomości"


async def _item_names(db: AsyncSession, keys: set[tuple[str, int]]) -> dict[tuple[str, int], str]:
    """Nazwy przedmiotów jak w szczegółach ogłoszenia (`part_number – name`, `producent model`)."""
    names: dict[tuple[str, int], str] = {}
    comp_ids = [i for t, i in keys if t == "component"]
    dev_ids = [i for t, i in keys if t == "device"]
    if comp_ids:
        rows = await db.execute(
            select(Component.id, Component.part_number, Component.name).where(Component.id.in_(comp_ids))
        )
        names.update((("component", i), f"{part} – {name}") for i, part, name in rows)
    if dev_ids:
        rows = await db.execute(
            select(Device.id, Device.manufacturer, Device.model).where(Device.id.in_(dev_ids))
        )
        names.update((("device", i), f"{man} {model}") for i, man, model in rows)
    return names


async def _message_notifications(db: AsyncSession, me: User) -> list[NotificationOut]:
    rows = await db.execute(
        select(
            Message.listing_id,
            User.username,
            Listing.title,
            Listing.user_id,
            func.count(Message.id),
            func.max(Message.created_at),
        )
        .join(Listing, Listing.id == Message.listing_id)
        .join(User, User.id == Message.sender_id)
        .where(Message.recipient_id == me.id, Message.read_at.is_(None))
        .group_by(Message.listing_id, User.username, Listing.title, Listing.user_id)
    )
    items = []
    for listing_id, sender, title, owner_id, count, last_at in rows:
        count = int(count)
        body = (
            f"{sender} pisze w sprawie „{title}”."
            if count == 1
            else f"{sender}: {_new_messages(count)} w sprawie „{title}”."
        )
        items.append(
            NotificationOut(
                id=f"message:{listing_id}:{sender}",
                type="message",
                title="Nowa wiadomość" if count == 1 else "Nowe wiadomości",
                body=body,
                created_at=last_at,
                listing_id=listing_id,
                # Wystawiający otwiera rozmowę z `with=<nick>`, zainteresowany bez niego.
                with_username=sender if owner_id == me.id else None,
                count=count,
            )
        )
    return items


async def _my_items(db: AsyncSession, me: User) -> set[tuple[str, int]]:
    """Przedmioty z mojego zapasu i moich aktywnych ogłoszeń (każdego typu)."""
    keys: set[tuple[str, int]] = set()
    for model, extra in ((InventoryItem, ()), (Listing, (Listing.is_active.is_(True),))):
        rows = await db.execute(
            select(model.component_id, model.device_id).where(model.user_id == me.id, *extra).distinct()
        )
        for comp_id, dev_id in rows:
            if comp_id is not None:
                keys.add(("component", int(comp_id)))
            elif dev_id is not None:
                keys.add(("device", int(dev_id)))
    return keys


async def _price_notifications(db: AsyncSession, me: User, since: datetime) -> list[NotificationOut]:
    keys = await _my_items(db, me)
    found: list[tuple[str, int, Decimal, int, datetime]] = []
    for item_type, column in (("component", Listing.component_id), ("device", Listing.device_id)):
        ids = [i for t, i in keys if t == item_type]
        if not ids:
            continue
        # Najnowsza sprzedaż po `since`, która weszła już do przeliczonej mediany.
        last_sale = (
            select(func.max(Listing.sold_at))
            .where(
                column == PriceStat.item_id,
                Listing.sold_price.is_not(None),
                Listing.sold_at > since,
                Listing.sold_at <= PriceStat.computed_at,
            )
            .scalar_subquery()
        )
        rows = await db.execute(
            select(PriceStat.item_id, PriceStat.median_price, PriceStat.sales_count, last_sale).where(
                PriceStat.item_type == item_type,
                PriceStat.item_id.in_(ids),
                PriceStat.period == "all",
                PriceStat.median_price.is_not(None),
                last_sale.is_not(None),
            )
        )
        found.extend((item_type, int(i), median, int(sales), sold_at) for i, median, sales, sold_at in rows)

    names = await _item_names(db, {(t, i) for t, i, *_ in found})
    return [
        NotificationOut(
            id=f"price:{item_type}:{item_id}",
            type="price",
            title="Nowa mediana ceny",
            body=f"{names.get((item_type, item_id), 'Przedmiot')}: mediana {_money(median)} z {sales} sprzedaży.",
            created_at=sold_at,
            item_type=item_type,
            item_id=item_id,
        )
        for item_type, item_id, median, sales, sold_at in found
    ]


async def _listing_notifications(db: AsyncSession, me: User, since: datetime) -> list[NotificationOut]:
    seeks = await db.execute(
        select(Listing.component_id, Listing.device_id).where(
            Listing.user_id == me.id, Listing.type == "seek", Listing.is_active.is_(True)
        )
    )
    comp_ids: set[int] = set()
    dev_ids: set[int] = set()
    for comp_id, dev_id in seeks:
        if comp_id is not None:
            comp_ids.add(int(comp_id))
        elif dev_id is not None:
            dev_ids.add(int(dev_id))
    matches = []
    if comp_ids:
        matches.append(Listing.component_id.in_(comp_ids))
    if dev_ids:
        matches.append(Listing.device_id.in_(dev_ids))
    if not matches:
        return []

    rows = (
        await db.execute(
            select(Listing, User.username)
            .join(User, User.id == Listing.user_id)
            .where(
                Listing.user_id != me.id,
                Listing.is_active.is_(True),
                Listing.type.in_(SUPPLY_TYPES),
                Listing.created_at > since,
                or_(*matches),
            )
        )
    ).all()
    keys = {
        ("component", l.component_id) if l.component_id is not None else ("device", l.device_id)
        for l, _ in rows
    }
    names = await _item_names(db, keys)
    items = []
    for listing, seller in rows:
        item_type, item_id = (
            ("component", listing.component_id)
            if listing.component_id is not None
            else ("device", listing.device_id)
        )
        offer = f"{seller} {_VERBS[listing.type]}: {names.get((item_type, item_id), listing.title)}"
        if listing.type == "sell" and listing.price is not None:
            offer += f" za {_money(listing.price)}"
        items.append(
            NotificationOut(
                id=f"listing:{listing.id}",
                type="listing",
                title="Nowa oferta",
                body=f"{offer}. Szukasz tego przedmiotu.",
                created_at=listing.created_at,
                listing_id=listing.id,
                item_type=item_type,
                item_id=item_id,
            )
        )
    return items


async def list_notifications(
    db: AsyncSession, me: User, since: datetime | None, page: PageParams
) -> NotificationPage:
    """Powiadomienia od najnowszych. Bez `since`: ostatnie `DEFAULT_SINCE_DAYS` dni wg zegara bazy."""
    now = await db.scalar(select(func.now()))
    since = _naive(since) or now - timedelta(days=DEFAULT_SINCE_DAYS)
    items = [
        *await _message_notifications(db, me),
        *await _price_notifications(db, me, since),
        *await _listing_notifications(db, me, since),
    ]
    items.sort(key=lambda n: (n.created_at, n.id), reverse=True)
    return NotificationPage(
        items=items[page.offset:page.offset + page.limit],
        total=len(items),
        limit=page.limit,
        offset=page.offset,
        since=since,
        now=now,
    )
