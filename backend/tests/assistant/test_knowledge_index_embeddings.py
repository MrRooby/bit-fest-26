"""Testy klienta `/v1/embeddings` na `httpx.MockTransport`."""

import json

import httpx
import numpy as np
import pytest

from app.core.knowledge_index.config import KnowledgeIndexSettings
from app.core.knowledge_index.embeddings import (
    EmbeddingBusyError,
    EmbeddingResponseError,
    EmbeddingTimeoutError,
    EmbeddingUpstreamError,
    OpenAICompatibleEmbeddingProvider,
    create_embedding_provider,
)


def _settings(**overrides) -> KnowledgeIndexSettings:
    values = {
        "rag_enabled": True,
        "embedding_base_url": "http://emb.local/v1/",
        "embedding_model": "bge-m3",
        "embedding_batch_size": 2,
        **overrides,
    }
    return KnowledgeIndexSettings(**values)


def _ok(inputs: list[str], *, reverse: bool = False) -> httpx.Response:
    data = [
        {"object": "embedding", "index": i, "embedding": [float(len(t)), 0.0, 3.0]}
        for i, t in enumerate(inputs)
    ]
    if reverse:
        data.reverse()
    return httpx.Response(200, json={"object": "list", "data": data, "model": "bge-m3"})


async def test_batches_prefixes_auth_and_normalization() -> None:
    requests: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        requests.append(
            {"url": str(request.url), "auth": request.headers.get("Authorization"), **body}
        )
        return _ok(body["input"], reverse=True)

    settings = _settings(
        embedding_api_key="secret",
        embedding_query_prefix="query: ",
        embedding_document_prefix="passage: ",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleEmbeddingProvider(settings, http_client=client)
        docs = await provider.embed(["a", "bb", "ccc", ""], kind="document")
        query = await provider.embed(["pytanie"], kind="query")
        await provider.aclose()
        assert not client.is_closed  # klient wstrzyknięty nie jest zamykany

    assert [len(r["input"]) for r in requests] == [2, 2, 1]
    assert requests[0]["url"] == "http://emb.local/v1/embeddings"
    assert requests[0]["auth"] == "Bearer secret"
    assert requests[0]["model"] == "bge-m3"
    assert requests[0]["input"] == ["passage: a", "passage: bb"]
    assert requests[1]["input"] == ["passage: ccc", "passage:  "]
    assert requests[2]["input"] == ["query: pytanie"]

    assert docs.shape == (4, 3) and docs.dtype == np.float32
    np.testing.assert_allclose(np.linalg.norm(docs, axis=1), 1.0, rtol=1e-6)
    # Kolejność według pola `index`, nie kolejności w odpowiedzi.
    assert docs[0, 0] < docs[2, 0]
    assert query.shape == (1, 3)


async def test_no_auth_header_without_key_and_empty_input() -> None:
    seen: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers.get("Authorization"))
        return _ok(json.loads(request.content)["input"])

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleEmbeddingProvider(_settings(), http_client=client)
        assert (await provider.embed([], kind="query")).shape == (0, 0)
        await provider.embed(["x"], kind="query")
    assert seen == [None]


@pytest.mark.parametrize(
    ("response", "error", "attrs"),
    [
        (httpx.Response(429, headers={"Retry-After": "7"}), EmbeddingBusyError, {"retry_after": 7}),
        (httpx.Response(503, text="down"), EmbeddingUpstreamError, {"status_code": 503}),
        (httpx.Response(400, text="bad model"), EmbeddingUpstreamError, {"status_code": 400}),
        (httpx.Response(200, text="nie json"), EmbeddingResponseError, {}),
        (httpx.Response(200, json={"data": "x"}), EmbeddingResponseError, {}),
        (httpx.Response(200, json={"data": [{"index": 0, "embedding": [1.0]}]}), EmbeddingResponseError, {}),
        (
            httpx.Response(
                200,
                content=b'{"data": [{"index": 0, "embedding": [NaN, 1.0]},'
                b' {"index": 1, "embedding": [1.0, 1.0]}]}',
            ),
            EmbeddingResponseError,
            {},
        ),
    ],
)
async def test_error_mapping(response, error, attrs) -> None:
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: response)) as client:
        provider = OpenAICompatibleEmbeddingProvider(_settings(), http_client=client)
        with pytest.raises(error) as excinfo:
            await provider.embed(["a", "b"], kind="document")
    for name, value in attrs.items():
        assert getattr(excinfo.value, name) == value


async def test_timeout_and_connection_errors() -> None:
    def timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    def refused(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    for handler, error in ((timeout, EmbeddingTimeoutError), (refused, EmbeddingUpstreamError)):
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = OpenAICompatibleEmbeddingProvider(_settings(), http_client=client)
            with pytest.raises(error):
                await provider.embed(["a"], kind="query")


async def test_closed_provider_refuses_requests() -> None:
    provider = OpenAICompatibleEmbeddingProvider(_settings())
    await provider.aclose()
    with pytest.raises(RuntimeError):
        await provider.embed(["a"], kind="query")


def test_factory_respects_rag_enabled() -> None:
    assert create_embedding_provider(_settings(rag_enabled=False)) is None
    provider = create_embedding_provider(_settings())
    assert isinstance(provider, OpenAICompatibleEmbeddingProvider)
    assert provider.model == "bge-m3"


def test_settings_defaults_and_env(monkeypatch) -> None:
    monkeypatch.setenv("RAG_ENABLED", "true")
    monkeypatch.setenv("EMBEDDING_MODEL", "nvidia/nv-embedqa")
    monkeypatch.setenv("RAG_MIN_SIMILARITY", "0.5")
    settings = KnowledgeIndexSettings(_env_file=None)
    assert settings.rag_enabled is True
    assert settings.embedding_model == "nvidia/nv-embedqa"
    assert settings.rag_min_similarity == 0.5
    assert settings.rag_linked_bonus == 0.05
    assert KnowledgeIndexSettings(_env_file=None, rag_enabled=False).rag_refresh_seconds == 300
