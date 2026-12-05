"""Testy zadania w tle `prices.jobs`: start, zatrzymanie, wyłączenie i odporność na błędy."""

import asyncio

import pytest
from fastapi import FastAPI

from app.core.config import get_settings
from app.modules.prices import jobs


@pytest.fixture
def job_env(monkeypatch: pytest.MonkeyPatch):
    """Ustawia zmienne środowiskowe zadania i czyści cache ustawień."""

    def apply(**env: str) -> None:
        for key, value in env.items():
            monkeypatch.setenv(key, value)
        get_settings.cache_clear()

    yield apply
    get_settings.cache_clear()


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    """Podmienia `recompute_prices`: pierwsze wywołanie rzuca wyjątek, kolejne kończą się sukcesem."""
    made: list[int] = []

    async def fake_recompute(session, **kwargs) -> int:
        made.append(kwargs["batch_size"])
        if len(made) == 1:
            raise RuntimeError("baza niedostępna")
        return 0

    monkeypatch.setattr(jobs, "recompute_prices", fake_recompute)
    return made


async def test_disabled_job_does_not_start(job_env, calls: list[int]) -> None:
    job_env(PRICE_RECOMPUTE_ENABLED="false", PRICE_RECOMPUTE_INITIAL_DELAY_SECONDS="0")
    app = FastAPI()
    await jobs.start_price_job(app)
    assert app.state.price_job_task is None
    await asyncio.sleep(0.05)
    assert calls == []
    await jobs.stop_price_job(app)


async def test_job_waits_for_initial_delay_and_stops(job_env, calls: list[int]) -> None:
    job_env(PRICE_RECOMPUTE_ENABLED="true", PRICE_RECOMPUTE_INITIAL_DELAY_SECONDS="60")
    app = FastAPI()
    await jobs.start_price_job(app)
    task = app.state.price_job_task
    await asyncio.sleep(0.05)
    assert not task.done()
    assert calls == []  # przed upływem opóźnienia baza nie jest dotykana
    await jobs.stop_price_job(app)
    assert task.done()
    assert app.state.price_job_task is None


async def test_job_survives_errors_and_repeats(job_env, calls: list[int]) -> None:
    job_env(
        PRICE_RECOMPUTE_ENABLED="true",
        PRICE_RECOMPUTE_INITIAL_DELAY_SECONDS="0",
        PRICE_RECOMPUTE_INTERVAL_HOURS="0.00001",  # ok. 36 ms
        PRICE_RECOMPUTE_BATCH_SIZE="7",
    )
    app = FastAPI()
    await jobs.start_price_job(app)
    task = app.state.price_job_task
    for _ in range(100):
        if len(calls) >= 3:
            break
        await asyncio.sleep(0.02)
    assert len(calls) >= 3  # pierwszy błąd nie zatrzymał pętli
    assert calls[0] == 7
    assert not task.done()
    await jobs.stop_price_job(app)
    assert task.done()
