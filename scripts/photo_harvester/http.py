"""Klient HTTP z limiterem (token bucket) per host, Retry-After i exponential backoff."""
from __future__ import annotations

import random
import sys
import threading
import time
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse

import httpx

USER_AGENT = "BimityComponentHarvester/1.1 (educational project)"


def user_agent(contact: str | None = None) -> str:
    """Wikimedia wymaga w User-Agent danych kontaktowych (URL albo e-mail) — podaje je użytkownik."""
    return f"BimityComponentHarvester/1.1 (educational project; {contact})" if contact else USER_AGENT


class RateLimiter:
    """Prosty token bucket: `rate` żądań/s, burst = 1."""

    def __init__(self, rate: float = 2.0, clock=time.monotonic, sleep=time.sleep):
        self.interval = 1.0 / rate
        self._next = 0.0
        self._clock, self._sleep = clock, sleep
        self._lock = threading.Lock()

    def wait(self) -> None:
        with self._lock:
            now = self._clock()
            delay = max(0.0, self._next - now)
            self._next = max(now, self._next) + self.interval
        if delay:
            self._sleep(delay)


def parse_retry_after(value: str | None, now: float | None = None) -> float | None:
    if not value:
        return None
    value = value.strip()
    if value.isdigit():
        return float(value)
    try:
        dt = parsedate_to_datetime(value)
        return max(0.0, dt.timestamp() - (now if now is not None else time.time()))
    except (TypeError, ValueError):
        return None


class HttpError(RuntimeError):
    pass


class HttpClient:
    def __init__(self, rate: float = 2.0, max_retries: int = 5, base_backoff: float = 1.0,
                 client: httpx.Client | None = None, sleep=time.sleep, timeout: float = 30.0,
                 contact: str | None = None):
        self._client = client or httpx.Client(headers={"User-Agent": user_agent(contact)}, timeout=timeout,
                                              follow_redirects=True)
        self._limiters: dict[str, RateLimiter] = {}
        self._pause_until: dict[str, float] = {}  # wspólna przerwa hosta po 429/503 (dla wszystkich wątków)
        self.rate, self.max_retries, self.base_backoff, self._sleep = rate, max_retries, base_backoff, sleep

    def _limiter(self, url: str) -> RateLimiter:
        host = urlparse(url).netloc
        return self._limiters.setdefault(host, RateLimiter(self.rate, sleep=self._sleep))

    def get(self, url: str, params: dict | None = None, headers: dict | None = None) -> httpx.Response:
        for attempt in range(self.max_retries + 1):
            host = urlparse(url).netloc
            lag = self._pause_until.get(host, 0.0) - time.monotonic()
            if lag > 0:
                self._sleep(lag)
            self._limiter(url).wait()
            try:
                r = self._client.get(url, params=params, headers=headers)
            except httpx.TransportError as e:
                if attempt == self.max_retries:
                    raise HttpError(f"transport error: {e}") from e
                self._sleep(self._backoff(attempt))
                continue
            if r.status_code in (429, 503):
                if attempt == self.max_retries:
                    raise HttpError(f"HTTP {r.status_code} po {attempt} próbach: {url}")
                wait = parse_retry_after(r.headers.get("Retry-After"))
                wait = wait if wait is not None else self._backoff(attempt)
                # kolejne próby dostają dodatkowy odstęp rosnący z numerem próby (łagodzi serię 429)
                wait += attempt * 5
                self._pause_until[host] = max(self._pause_until.get(host, 0.0), time.monotonic() + wait)
                print(f"[http] {r.status_code} {host}: czekam {wait:.0f}s (próba {attempt + 1})", file=sys.stderr, flush=True)
                self._sleep(wait)
                continue
            if r.status_code >= 500:
                if attempt == self.max_retries:
                    raise HttpError(f"HTTP {r.status_code}: {url}")
                self._sleep(self._backoff(attempt))
                continue
            r.raise_for_status()
            return r
        raise HttpError("unreachable")

    def _backoff(self, attempt: int) -> float:
        return self.base_backoff * (2 ** attempt) * (0.5 + random.random() / 2)
