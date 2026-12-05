"""Zadanie w tle przeliczające mediany cen do `price_stats` (raz dziennie, porcjami).

Pierwsze przeliczenie dopiero po `price_recompute_initial_delay_seconds`, więc sam start aplikacji
nie dotyka bazy. Błąd przeliczenia jest logowany, a pętla czeka na kolejny termin.
"""

import asyncio
import contextlib
import logging

from fastapi import FastAPI

from app.core.config import CoreSettings, get_settings
from app.core.db import get_sessionmaker
from app.modules.prices.service import recompute_prices

logger = logging.getLogger(__name__)

_TASK_ATTR = "price_job_task"


async def run_once(settings: CoreSettings) -> None:
    """Jedno przeliczenie w osobnej sesji; wyjątki są logowane, nie przerywają pętli."""
    try:
        async with get_sessionmaker()() as session:
            await recompute_prices(
                session,
                batch_size=settings.price_recompute_batch_size,
                pause_seconds=settings.price_recompute_batch_pause_seconds,
            )
    except asyncio.CancelledError:
        raise
    except Exception:
        logger.exception("Przeliczanie median cen nie powiodło się; kolejna próba w następnym terminie.")


async def _price_loop(settings: CoreSettings) -> None:
    await asyncio.sleep(settings.price_recompute_initial_delay_seconds)
    while True:
        await run_once(settings)
        await asyncio.sleep(settings.price_recompute_interval_hours * 3600)


async def start_price_job(app: FastAPI) -> None:
    """Uruchamia pętlę przeliczania median (wołane w lifespan)."""
    settings = get_settings()
    if not settings.price_recompute_enabled:
        setattr(app.state, _TASK_ATTR, None)
        logger.info("Przeliczanie median cen wyłączone (PRICE_RECOMPUTE_ENABLED=false).")
        return
    task = asyncio.create_task(_price_loop(settings), name="price-recompute")
    setattr(app.state, _TASK_ATTR, task)


async def stop_price_job(app: FastAPI) -> None:
    """Zatrzymuje pętlę przeliczania median (wołane przy zamykaniu aplikacji)."""
    task: asyncio.Task | None = getattr(app.state, _TASK_ATTR, None)
    if task is None:
        return
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError, Exception):
        await task
    setattr(app.state, _TASK_ATTR, None)
