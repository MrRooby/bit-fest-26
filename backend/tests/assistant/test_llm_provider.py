"""Testy adaptera OpenAI-compatible LLM z użyciem httpx.MockTransport."""

import asyncio
import json
import logging
from datetime import UTC, datetime, timedelta
from email.utils import format_datetime

import httpx
import pytest

from app.modules.assistant.ai.base import (
    LLMBusyError,
    LLMModelGoneError,
    LLMResponseError,
    LLMTimeoutError,
    LLMUpstreamError,
)
from app.modules.assistant.ai.llm_provider import (
    OpenAICompatibleLLMProvider,
    parse_retry_after,
    strip_thinking,
)
from app.modules.assistant.config import AssistantSettings

MESSAGES = [
    {"role": "system", "content": "system"},
    {"role": "user", "content": "Do czego służy NE555?"},
]


def _settings(**overrides) -> AssistantSettings:
    base = AssistantSettings(_env_file=None, llm_api_key="nvapi-test")
    return base.model_copy(update=overrides)


def _completion(content, *, finish_reason: str = "stop", **extra) -> httpx.Response:
    body = {
        "model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
        "choices": [{"message": {"content": content}, "finish_reason": finish_reason}],
        "usage": {"prompt_tokens": 120, "completion_tokens": 40, "total_tokens": 160},
        **extra,
    }
    return httpx.Response(200, json=body)


async def _complete(handler, **settings_overrides):
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleLLMProvider(_settings(**settings_overrides), http_client=client)
        return await provider.complete(MESSAGES)


async def test_complete_sends_openai_payload_and_returns_answer() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("Authorization")
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return _completion("NE555 to popularny układ czasowy.")

    result = await _complete(handler)

    assert captured["url"] == "https://integrate.api.nvidia.com/v1/chat/completions"
    assert captured["auth"] == "Bearer nvapi-test"
    body = captured["body"]
    assert body["model"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert body["messages"] == MESSAGES
    assert body["temperature"] == 0.2
    assert body["max_tokens"] == 1200
    assert body["stream"] is False
    assert body["chat_template_kwargs"] == {"enable_thinking": False}

    assert result.answer == "NE555 to popularny układ czasowy."
    assert result.model == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert result.finish_reason == "stop"
    assert result.usage.total_tokens == 160


async def test_thinking_toggle_is_sent_when_configured() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return _completion("ok")

    await _complete(handler, llm_enable_thinking=True)
    assert captured["body"]["chat_template_kwargs"] == {"enable_thinking": True}


async def test_thinking_param_is_omitted_when_none() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return _completion("ok")

    await _complete(handler, llm_enable_thinking=None)
    assert "chat_template_kwargs" not in captured["body"]


async def test_think_block_and_reasoning_content_are_dropped() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": "<think>Użytkownik pyta o NE555...</think>\n\nTo timer.",
                            "reasoning_content": "długie rozumowanie",
                        },
                        "finish_reason": "stop",
                    }
                ]
            },
        )

    result = await _complete(handler)
    assert result.answer == "To timer."
    # Brak pola "model" w odpowiedzi: bierzemy model z konfiguracji.
    assert result.model == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert result.usage.total_tokens is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("<think>a</think>Odpowiedź", "Odpowiedź"),
        ("<THINK>a\nb</THINK> Odpowiedź ", "Odpowiedź"),
        ("rozumowanie bez otwarcia</think>\nOdpowiedź", "Odpowiedź"),
        ("Odpowiedź<think>urwane rozumowanie", "Odpowiedź"),
        ("<think>tylko rozumowanie", ""),
        ("Czysta odpowiedź", "Czysta odpowiedź"),
    ],
)
def test_strip_thinking(raw: str, expected: str) -> None:
    assert strip_thinking(raw) == expected


async def test_content_as_list_of_parts_is_joined() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return _completion([{"type": "text", "text": "Część 1"}, {"type": "text", "text": "Część 2"}])

    result = await _complete(handler)
    assert result.answer == "Część 1\nCzęść 2"


async def test_empty_answer_after_thinking_raises_with_hint() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return _completion("<think>bardzo długie rozumowanie", finish_reason="length")

    with pytest.raises(LLMResponseError, match="max_tokens"):
        await _complete(handler)


async def test_null_content_raises_response_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return _completion(None)

    with pytest.raises(LLMResponseError):
        await _complete(handler)


async def test_rate_limit_maps_to_busy_with_retry_after() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, headers={"Retry-After": "12"}, json={"detail": "Too Many"})

    with pytest.raises(LLMBusyError) as exc_info:
        await _complete(handler)
    assert exc_info.value.retry_after == 12


async def test_rate_limit_without_retry_after() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text="rate limited")

    with pytest.raises(LLMBusyError) as exc_info:
        await _complete(handler)
    assert exc_info.value.retry_after is None


async def test_gone_model_maps_to_model_gone_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(410, json={"detail": "model deprecated"})

    with pytest.raises(LLMModelGoneError) as exc_info:
        await _complete(handler)
    assert exc_info.value.status_code == 410
    assert isinstance(exc_info.value, LLMUpstreamError)


@pytest.mark.parametrize("status", [500, 502, 503, 401])
async def test_http_errors_map_to_upstream_error(status: int) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, text="błąd")

    with pytest.raises(LLMUpstreamError) as exc_info:
        await _complete(handler)
    assert exc_info.value.status_code == status
    assert not isinstance(exc_info.value, LLMModelGoneError)


async def test_timeout_maps_to_timeout_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timeout", request=request)

    with pytest.raises(LLMTimeoutError):
        await _complete(handler)


async def test_connection_error_maps_to_upstream_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("odmowa połączenia", request=request)

    with pytest.raises(LLMUpstreamError) as exc_info:
        await _complete(handler)
    assert exc_info.value.status_code is None


async def test_invalid_json_maps_to_response_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html>nie json</html>")

    with pytest.raises(LLMResponseError):
        await _complete(handler)


async def test_missing_choices_maps_to_response_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": []})

    with pytest.raises(LLMResponseError):
        await _complete(handler)


async def test_no_authorization_header_without_api_key() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["auth"] = request.headers.get("Authorization")
        return _completion("ok")

    await _complete(handler, llm_api_key="")
    assert captured["auth"] is None


async def test_busy_when_semaphore_wait_exceeds_queue_timeout() -> None:
    release = asyncio.Event()

    async def handler(request: httpx.Request) -> httpx.Response:
        await release.wait()
        return _completion("ok")

    settings = _settings(llm_max_concurrency=1, llm_queue_timeout_seconds=0.05)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleLLMProvider(settings, http_client=client)
        first = asyncio.create_task(provider.complete(MESSAGES))
        await asyncio.sleep(0.01)

        with pytest.raises(LLMBusyError) as exc_info:
            await provider.complete(MESSAGES)
        assert exc_info.value.retry_after is None

        release.set()
        assert (await first).answer == "ok"


async def test_semaphore_is_released_after_error() -> None:
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(500, text="błąd")
        return _completion("ok")

    settings = _settings(llm_max_concurrency=1, llm_queue_timeout_seconds=0.05)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleLLMProvider(settings, http_client=client)
        with pytest.raises(LLMUpstreamError):
            await provider.complete(MESSAGES)
        assert (await provider.complete(MESSAGES)).answer == "ok"


@pytest.mark.parametrize(
    ("value", "expected"),
    [(None, None), ("", None), ("7", 7), ("2.5", 3), ("-3", 0), ("nonsens", None)],
)
def test_parse_retry_after_seconds(value, expected) -> None:
    assert parse_retry_after(value) == expected


def test_parse_retry_after_http_date() -> None:
    moment = datetime.now(UTC) + timedelta(seconds=30)
    parsed = parse_retry_after(format_datetime(moment, usegmt=True))
    assert parsed is not None
    assert 25 <= parsed <= 31


@pytest.mark.parametrize(
    ("status", "detail"),
    [
        (400, "Unknown field: chat_template_kwargs"),
        (422, "Extra inputs are not permitted: enable_thinking"),
        (400, "Unexpected parameter in request body"),
    ],
)
async def test_thinking_kwargs_error_disables_and_retries_and_remembers(
    status: int, detail: str, caplog
) -> None:
    caplog.set_level(logging.WARNING)
    payloads: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        payloads.append(body)
        if "chat_template_kwargs" in body:
            return httpx.Response(status, json={"detail": detail})
        return _completion("Po wyłączeniu parametru działa.")

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        provider = OpenAICompatibleLLMProvider(_settings(), http_client=client)
        first = await provider.complete(MESSAGES)
        second = await provider.complete(MESSAGES)

    assert first.answer == "Po wyłączeniu parametru działa."
    assert second.answer == "Po wyłączeniu parametru działa."
    assert len(payloads) == 3
    assert "chat_template_kwargs" in payloads[0]
    assert "chat_template_kwargs" not in payloads[1]
    assert "chat_template_kwargs" not in payloads[2]
    assert any("chat_template_kwargs" in rec.message for rec in caplog.records)


async def test_other_400_error_does_not_retry() -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(400, json={"detail": "Invalid model name"})

    with pytest.raises(LLMUpstreamError) as exc_info:
        await _complete(handler)
    assert exc_info.value.status_code == 400
    assert calls == 1


async def test_empty_content_with_reasoning_logs_details(caplog) -> None:
    caplog.set_level(logging.WARNING)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "model": "test-model",
                "choices": [
                    {
                        "message": {"content": "", "reasoning_content": "abcde"},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
            },
        )

    with pytest.raises(LLMResponseError, match="rozumowanie"):
        await _complete(handler)
    assert any(
        "model=test-model" in rec.message
        and "finish_reason=stop" in rec.message
        and "reasoning_len=5" in rec.message
        and "total_tokens" in rec.message
        for rec in caplog.records
    )


async def test_upstream_error_paths_log_warnings(caplog) -> None:
    caplog.set_level(logging.WARNING)

    with pytest.raises(LLMBusyError):
        await _complete(lambda req: httpx.Response(429, headers={"Retry-After": "9"}))
    assert any("429" in r.message and "retry_after=9" in r.message for r in caplog.records)

    caplog.clear()
    with pytest.raises(LLMTimeoutError):
        await _complete(lambda req: (_ for _ in ()).throw(httpx.ReadTimeout("t", request=req)))
    assert any("czas oczekiwania" in r.message for r in caplog.records)

    caplog.clear()
    with pytest.raises(LLMUpstreamError):
        await _complete(lambda req: (_ for _ in ()).throw(httpx.ConnectError("c", request=req)))
    assert any("połączenia" in r.message for r in caplog.records)

    caplog.clear()
    with pytest.raises(LLMResponseError):
        await _complete(lambda req: httpx.Response(200, text="{bad json"))
    assert any("JSON" in r.message for r in caplog.records)

    caplog.clear()
    with pytest.raises(LLMResponseError):
        await _complete(lambda req: httpx.Response(200, json={"choices": []}))
    assert any("struktura" in r.message for r in caplog.records)


async def test_closed_provider_raises_runtime_error() -> None:
    provider = OpenAICompatibleLLMProvider(_settings())
    await provider.aclose()
    with pytest.raises(RuntimeError, match="zamknięty"):
        await provider.complete(MESSAGES)


async def test_api_key_is_stripped_for_authorization_header() -> None:
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["auth"] = request.headers.get("Authorization")
        return _completion("ok")

    await _complete(handler, llm_api_key="  nvapi-trimmed \n")
    assert captured["auth"] == "Bearer nvapi-trimmed"


async def test_extract_usage_ignores_booleans() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}],
                "usage": {
                    "prompt_tokens": True,
                    "completion_tokens": 12,
                    "total_tokens": False,
                },
            },
        )

    result = await _complete(handler)
    assert result.usage.prompt_tokens is None
    assert result.usage.completion_tokens == 12
    assert result.usage.total_tokens is None
