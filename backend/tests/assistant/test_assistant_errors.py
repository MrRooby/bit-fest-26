"""Testy mapowania wyjątków asystenta na kontrakt błędów API."""

import httpx
import pytest

from app.modules.assistant.ai.base import (
    LLMBusyError,
    LLMModelGoneError,
    LLMResponseError,
    LLMTimeoutError,
    LLMUpstreamError,
)
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.errors import map_assistant_error
from app.modules.assistant.schemas import AskRequest
from app.modules.assistant.service import (
    AssistantDisabledError,
    AssistantValidationError,
    create_assistant_service,
)


@pytest.mark.parametrize(
    ("exc", "status", "error"),
    [
        (AssistantValidationError("Pytanie za długie."), 422, "validation_error"),
        (AssistantDisabledError("off"), 503, "assistant_disabled"),
        (LLMBusyError("429"), 503, "assistant_busy"),
        (LLMTimeoutError("timeout"), 504, "assistant_timeout"),
        (LLMUpstreamError("500", status_code=500), 502, "assistant_upstream_error"),
        (LLMModelGoneError("410", status_code=410), 502, "assistant_upstream_error"),
        (LLMResponseError("pusto"), 502, "assistant_upstream_error"),
    ],
)
def test_maps_exceptions_to_contract(exc: Exception, status: int, error: str) -> None:
    info = map_assistant_error(exc)
    assert info is not None
    assert info.status_code == status
    assert info.body["error"] == error
    assert info.body["message"]


def test_busy_with_retry_after_sets_header() -> None:
    info = map_assistant_error(LLMBusyError("429", retry_after=12))
    assert info is not None
    assert info.headers == {"Retry-After": "12"}


def test_busy_without_retry_after_has_no_header() -> None:
    info = map_assistant_error(LLMBusyError("zajęte"))
    assert info is not None
    assert info.headers == {}


def test_upstream_details_are_not_exposed() -> None:
    info = map_assistant_error(LLMUpstreamError("HTTP 500: wewnętrzny ślad nvapi-xyz"))
    assert info is not None
    assert "nvapi" not in info.message


def test_validation_message_is_passed_through() -> None:
    info = map_assistant_error(AssistantValidationError("Pytanie może mieć najwyżej 10 znaków."))
    assert info is not None
    assert info.message == "Pytanie może mieć najwyżej 10 znaków."


def test_foreign_exceptions_are_not_mapped() -> None:
    assert map_assistant_error(ValueError("coś innego")) is None


# --- create_assistant_service ------------------------------------------------------------


def _settings(**overrides) -> AssistantSettings:
    return AssistantSettings(_env_file=None).model_copy(update=overrides)


async def test_factory_disabled_module_never_calls_network() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("Wyłączony moduł nie może wołać sieci.")

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        for settings in (_settings(), _settings(assistant_enabled=True, llm_api_key="")):
            service = create_assistant_service(settings, http_client=client)
            assert service.status().enabled is False
            with pytest.raises(AssistantDisabledError):
                await service.ask(AskRequest(question="Do czego NE555?"))
            await service.aclose()


async def test_factory_ready_module_answers_through_shared_client() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": [{"message": {"content": "Timer."}}]})

    settings = _settings(assistant_enabled=True, llm_api_key="nvapi-test")
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        service = create_assistant_service(settings, http_client=client)
        assert service.status().enabled is True
        response = await service.ask(AskRequest(question="Do czego NE555?"))
        await service.aclose()
        # Współdzielony klient należy do aplikacji: serwis go nie zamyka.
        assert not client.is_closed

    assert response.answer == "Timer."
    assert response.sources == []
