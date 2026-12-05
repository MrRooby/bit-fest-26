"""Klient embeddingów zgodny z OpenAI `/v1/embeddings` (Ollama, NVIDIA NIM, vLLM).

Wzorem `assistant/ai/llm_provider.py`: limit współbieżności, timeout, wsadowanie (`input`
jako lista), opcjonalne prefiksy zapytania/dokumentu i mapowanie błędów HTTP.
Wynik to macierz `float32` z wierszami znormalizowanymi do długości 1.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Sequence
from typing import Any, Literal, Protocol

import httpx
import numpy as np

from app.core.knowledge_index.config import KnowledgeIndexSettings

logger = logging.getLogger(__name__)

EmbeddingKind = Literal["query", "document"]


class EmbeddingError(Exception):
    """Bazowy błąd dostawcy embeddingów."""


class EmbeddingBusyError(EmbeddingError):
    """429 u dostawcy albo brak wolnego slotu w backendzie."""

    def __init__(self, message: str, *, retry_after: int | None = None) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class EmbeddingTimeoutError(EmbeddingError):
    """Przekroczono czas oczekiwania na serwer embeddingów."""


class EmbeddingUpstreamError(EmbeddingError):
    """Serwer zwrócił błąd HTTP (4xx/5xx) albo połączenie się nie udało."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class EmbeddingResponseError(EmbeddingError):
    """Odpowiedź ma nieoczekiwaną strukturę (brak wektorów, różne wymiary)."""


class EmbeddingProvider(Protocol):
    """Wspólny interfejs dostawców embeddingów."""

    @property
    def model(self) -> str: ...

    async def embed(self, texts: Sequence[str], *, kind: EmbeddingKind) -> np.ndarray:
        """Zwraca macierz (len(texts), wymiar) float32, wiersze o normie 1."""
        ...

    async def aclose(self) -> None: ...


def normalize_rows(matrix: np.ndarray) -> np.ndarray:
    """Normalizuje wiersze do długości 1 (iloczyn skalarny = podobieństwo kosinusowe)."""
    matrix = np.asarray(matrix, dtype=np.float32)
    if matrix.ndim == 1:
        matrix = matrix.reshape(1, -1)
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return matrix / norms


def _parse_retry_after(value: str | None) -> int | None:
    if not value:
        return None
    try:
        return max(0, int(float(value.strip())))
    except ValueError:
        return None


class OpenAICompatibleEmbeddingProvider:
    """Klient `/v1/embeddings`. Jedna instancja na proces (semafor dla całego backendu)."""

    def __init__(
        self,
        settings: KnowledgeIndexSettings,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._http_client = http_client
        self._owns_http_client = http_client is None
        self._closed = False
        self._semaphore = asyncio.Semaphore(settings.embedding_max_concurrency)

    @property
    def model(self) -> str:
        return self._settings.embedding_model

    def _client(self) -> httpx.AsyncClient:
        if self._closed:
            raise RuntimeError("Klient embeddingów został już zamknięty.")
        if self._http_client is None:
            self._http_client = httpx.AsyncClient(
                timeout=self._settings.embedding_timeout_seconds
            )
        return self._http_client

    async def aclose(self) -> None:
        self._closed = True
        if self._owns_http_client and self._http_client is not None:
            await self._http_client.aclose()
            self._http_client = None

    def _prefixed(self, texts: Sequence[str], kind: EmbeddingKind) -> list[str]:
        prefix = (
            self._settings.embedding_query_prefix
            if kind == "query"
            else self._settings.embedding_document_prefix
        )
        # Puste wejście bywa odrzucane przez serwery; spacja daje poprawny (neutralny) wektor.
        return [f"{prefix}{t}" if t.strip() else f"{prefix} " for t in texts]

    async def embed(self, texts: Sequence[str], *, kind: EmbeddingKind) -> np.ndarray:
        if not texts:
            return np.zeros((0, 0), dtype=np.float32)
        inputs = self._prefixed(texts, kind)
        size = self._settings.embedding_batch_size
        parts = [
            await self._embed_batch(inputs[start : start + size])
            for start in range(0, len(inputs), size)
        ]
        dims = {p.shape[1] for p in parts}
        if len(dims) != 1:
            raise EmbeddingResponseError(f"Różne wymiary wektorów w partiach: {sorted(dims)}.")
        return normalize_rows(np.vstack(parts))

    async def _embed_batch(self, batch: list[str]) -> np.ndarray:
        try:
            async with asyncio.timeout(self._settings.embedding_timeout_seconds):
                await self._semaphore.acquire()
        except TimeoutError as exc:
            raise EmbeddingBusyError("Brak wolnego slotu klienta embeddingów.") from exc
        try:
            response = await self._post(batch)
        finally:
            self._semaphore.release()
        self._raise_for_status(response)
        return self._parse(response, expected=len(batch))

    async def _post(self, batch: list[str]) -> httpx.Response:
        url = f"{self._settings.embedding_base_url.rstrip('/')}/embeddings"
        headers = {"Content-Type": "application/json", "Accept": "application/json"}
        if api_key := self._settings.embedding_api_key.strip():
            headers["Authorization"] = f"Bearer {api_key}"
        payload: dict[str, Any] = {"model": self.model, "input": batch}
        try:
            return await self._client().post(
                url,
                headers=headers,
                json=payload,
                timeout=self._settings.embedding_timeout_seconds,
            )
        except httpx.TimeoutException as exc:
            raise EmbeddingTimeoutError(
                f"Przekroczono czas oczekiwania ({self._settings.embedding_timeout_seconds} s) "
                "na serwer embeddingów."
            ) from exc
        except httpx.HTTPError as exc:
            raise EmbeddingUpstreamError(f"Błąd połączenia z serwerem embeddingów: {exc}") from exc

    def _raise_for_status(self, response: httpx.Response) -> None:
        status = response.status_code
        if status < 400:
            return
        snippet = response.text[:300].strip()
        if status == 429:
            raise EmbeddingBusyError(
                "Limit zapytań do serwera embeddingów został wyczerpany.",
                retry_after=_parse_retry_after(response.headers.get("Retry-After")),
            )
        logger.warning(
            "Serwer embeddingów zwrócił HTTP %s (model=%s): %s", status, self.model, snippet
        )
        raise EmbeddingUpstreamError(
            f"Serwer embeddingów zwrócił błąd HTTP {status}: {snippet}", status_code=status
        )

    def _parse(self, response: httpx.Response, *, expected: int) -> np.ndarray:
        try:
            data = response.json()
            items = data["data"]
            if not isinstance(items, list):
                raise TypeError("pole data nie jest listą")
            ordered = sorted(
                items, key=lambda item: item.get("index", 0) if isinstance(item, dict) else 0
            )
            vectors = [item["embedding"] for item in ordered]
            matrix = np.asarray(vectors, dtype=np.float32)
        except (ValueError, KeyError, TypeError, AttributeError) as exc:
            raise EmbeddingResponseError(
                "Nieoczekiwana struktura odpowiedzi serwera embeddingów."
            ) from exc
        if matrix.ndim != 2 or matrix.shape[0] != expected or matrix.shape[1] == 0:
            raise EmbeddingResponseError(
                f"Serwer embeddingów zwrócił {matrix.shape} zamiast ({expected}, wymiar)."
            )
        if not np.all(np.isfinite(matrix)):
            raise EmbeddingResponseError("Wektor zawiera wartości nieskończone lub NaN.")
        return matrix


def create_embedding_provider(
    settings: KnowledgeIndexSettings, *, http_client: httpx.AsyncClient | None = None
) -> EmbeddingProvider | None:
    """Klient embeddingów albo `None`, gdy `RAG_ENABLED=false`."""
    if not settings.rag_enabled:
        return None
    return OpenAICompatibleEmbeddingProvider(settings, http_client=http_client)
