"""Zadanie w tle przeliczające mediany cen do `price_stats` (raz dziennie, porcjami)."""

from fastapi import FastAPI


async def start_price_job(app: FastAPI) -> None:
    """Uruchamia pętlę przeliczania median (wołane w lifespan)."""


async def stop_price_job(app: FastAPI) -> None:
    """Zatrzymuje pętlę przeliczania median (wołane przy zamykaniu aplikacji)."""
