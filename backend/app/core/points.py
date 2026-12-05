"""Punkty i poziomy użytkowników (API.md, moduł points).

`award` wywołują inne moduły w tej samej transakcji co akcja (bez własnego commit).
Usunięcie treści nie odbiera punktów.
"""

from typing import Literal

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import CoreSettings, get_settings
from app.core.models import PointEvent, User

PointAction = Literal[
    "instruction_added",
    "component_added",
    "device_added",
    "doc_added",
    "forum_post_added",
    "listing_added",
    "item_sold",
    "item_bought",
]


def points_for(action: PointAction, settings: CoreSettings | None = None) -> int:
    settings = settings or get_settings()
    return int(getattr(settings, f"points_{action}"))


def level_for(points: int, settings: CoreSettings | None = None) -> int:
    """Poziom użytkownika: 1 od zera, kolejny co `level_step` punktów."""
    settings = settings or get_settings()
    return points // settings.level_step + 1


def vote_weight_for(points: int, settings: CoreSettings | None = None) -> int:
    """Waga głosu zaufania: poziom głosującego, najwyżej `vote_weight_cap`."""
    settings = settings or get_settings()
    return min(level_for(points, settings), settings.vote_weight_cap)


async def award(
    db: AsyncSession, user_id: int, action: PointAction, ref_id: int | None = None
) -> int:
    """Dodaje wpis do `point_events` i zwiększa `users.points`. Zwraca przyznane punkty."""
    amount = points_for(action)
    db.add(PointEvent(user_id=user_id, action=action, ref_id=ref_id, points=amount))
    await db.execute(update(User).where(User.id == user_id).values(points=User.points + amount))
    return amount
