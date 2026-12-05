"""Testy warstwy serwisowej asystenta z fake providerem i lookupem w pamięci."""

from typing import Any

import pytest

from app.modules.assistant.ai.base import LLMBusyError
from app.modules.assistant.ai.prompts import REFERENCE_TAG
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import (
    ComponentInfo,
    DeviceComponentInfo,
    DeviceInfo,
    InMemoryKnowledgeLookup,
    InstructionInfo,
)
from app.modules.assistant.schemas import AskRequest, LLMResult
from app.modules.assistant.service import (
    AssistantDisabledError,
    AssistantService,
    AssistantValidationError,
    KnowledgeContext,
    detect_safety_warnings,
    extract_search_terms,
)

NE555 = ComponentInfo(
    id=1,
    part_number="NE555",
    name="Timer",
    manufacturer="Texas Instruments",
    category="układ scalony",
    description="Popularny układ czasowy.",
    manufacturer_doc_url="https://www.ti.com/lit/ds/symlink/ne555.pdf",
    is_verified=True,
)
LM7805 = ComponentInfo(
    id=2,
    part_number="LM7805",
    name="Stabilizator 5V",
    alldatasheet_url="https://www.alldatasheet.com/view.jsp?Searchword=LM7805",
)
PSU = DeviceInfo(
    id=10,
    manufacturer="Chieftec",
    model="GPA-500S",
    category="zasilacz ATX",
    components=[DeviceComponentInfo(component=LM7805, quantity=2)],
)
REGULATED = InstructionInfo(
    id=100, title="Zasilacz warsztatowy 5V", content="Krok 1...", component_ids=[2]
)


class FakeProvider:
    def __init__(self, answer: str = "Odpowiedź testowa.", error: Exception | None = None):
        self.answer = answer
        self.error = error
        self.calls: list[list[dict[str, Any]]] = []

    async def complete(self, messages: list[dict[str, Any]]) -> LLMResult:
        self.calls.append(messages)
        if self.error:
            raise self.error
        return LLMResult(answer=self.answer, model="fake-model")

    async def aclose(self) -> None:
        return None


class BrokenKnowledge(InMemoryKnowledgeLookup):
    async def search_components(self, terms, limit):
        raise RuntimeError("baza leży")


def _settings(**overrides) -> AssistantSettings:
    base = AssistantSettings(_env_file=None, assistant_enabled=True, llm_api_key="nvapi-test")
    return base.model_copy(update=overrides)


def _kb() -> InMemoryKnowledgeLookup:
    return InMemoryKnowledgeLookup(
        components=[NE555, LM7805], devices=[PSU], instructions=[REGULATED]
    )


def _service(provider=None, knowledge=None, **settings) -> AssistantService:
    return AssistantService(
        _settings(**settings),
        provider if provider is not None else FakeProvider(),
        knowledge if knowledge is not None else _kb(),
    )


# --- extract_search_terms ----------------------------------------------------------------


def test_extract_search_terms_finds_part_numbers_and_models() -> None:
    terms = extract_search_terms("Czy NE555 i ATmega328P są w zasilaczu GPA-500S?")
    assert terms == ["NE555", "ATmega328P", "GPA-500S"]


def test_extract_search_terms_skips_values_with_units_and_plain_words() -> None:
    terms = extract_search_terms("Kondensator 100uF na 25V, 2.2k, 230V, ogniwo 18650, Li-ion")
    assert terms == []


def test_extract_search_terms_deduplicates_and_limits() -> None:
    assert extract_search_terms("NE555 ne-555 NE555") == ["NE555"]
    assert len(extract_search_terms(" ".join(f"AB{i}" for i in range(100, 120)))) == 6


# --- detect_safety_warnings --------------------------------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        "Jak bezpiecznie rozebrać urządzenie na 230 V?",
        "Co odzyskać z zasilacza ATX?",
        "Czy mogę odzyskać ogniwa 18650 z baterii laptopa?",
        "Rozbieram starą mikrofalówkę",
        "Kineskop z telewizora CRT",
        "Akumulator samochodowy do falownika",
        "Kondensator z lampy błyskowej",
    ],
)
def test_detect_safety_warnings_flags_high_risk_topics(text: str) -> None:
    assert detect_safety_warnings(text)


def test_detect_safety_warnings_ignores_low_risk() -> None:
    assert detect_safety_warnings("Do czego służy NE555 w migaczu LED na 5V?") == []


def test_detect_safety_warnings_has_no_duplicates() -> None:
    warnings = detect_safety_warnings("230V", "napięcie sieciowe 230 V", "gniazdko")
    assert len(warnings) == 1


# --- KnowledgeContext ------------------------------------------------------------------------


def test_context_text_and_sources() -> None:
    context = KnowledgeContext(components=[NE555], devices=[PSU], instructions=[REGULATED])
    text = context.to_prompt_text()

    assert text is not None
    assert "[Komponent #1] NE555 — Timer" in text
    assert "zweryfikowane przez społeczność" in text
    assert "https://www.ti.com/lit/ds/symlink/ne555.pdf" in text
    assert "[Urządzenie #10] Chieftec GPA-500S" in text
    assert "jeszcze niezweryfikowane" in text
    assert "LM7805 (#2) x2" in text
    assert "[Instrukcja #100] Zasilacz warsztatowy 5V" in text

    sources = context.to_sources()
    assert [(s.type, s.id) for s in sources] == [
        ("component", 1),
        ("device", 10),
        ("instruction", 100),
    ]
    assert sources[0].url == "https://www.ti.com/lit/ds/symlink/ne555.pdf"
    assert sources[2].url is None


def test_empty_context() -> None:
    context = KnowledgeContext()
    assert context.to_prompt_text() is None
    assert context.to_sources() == []


def test_long_descriptions_are_truncated() -> None:
    long = NE555.model_copy(update={"description": "x" * 5000})
    text = KnowledgeContext(components=[long]).to_prompt_text()
    assert text is not None
    assert len(text) < 1000


# --- AssistantService ------------------------------------------------------------------------


def test_status_reflects_readiness() -> None:
    assert _service().status().enabled is True
    assert _service(llm_api_key="").status().enabled is False
    assert _service(assistant_enabled=False).status().enabled is False
    status = _service(assistant_max_question_chars=500).status()
    assert status.max_question_chars == 500
    assert status.provider_type == "cloud"


async def test_ask_when_disabled_raises_without_calling_llm() -> None:
    provider = FakeProvider()
    service = _service(provider=provider, assistant_enabled=False)
    with pytest.raises(AssistantDisabledError):
        await service.ask(AskRequest(question="Co to NE555?"))
    assert provider.calls == []


async def test_ask_without_provider_is_disabled() -> None:
    service = AssistantService(_settings(), None, _kb())
    with pytest.raises(AssistantDisabledError):
        await service.ask(AskRequest(question="Co to NE555?"))


async def test_ask_rejects_too_long_question() -> None:
    service = _service(assistant_max_question_chars=50)
    with pytest.raises(AssistantValidationError):
        await service.ask(AskRequest(question="a" * 51))


async def test_ask_uses_prelookup_by_part_number() -> None:
    provider = FakeProvider(answer="NE555 to timer.")
    response = await _service(provider=provider).ask(AskRequest(question="Do czego NE555?"))

    assert response.answer == "NE555 to timer."
    assert response.model == "fake-model"
    assert [(s.type, s.id) for s in response.sources] == [("component", 1)]
    user_message = provider.calls[0][-1]["content"]
    assert "[Komponent #1] NE555" in user_message


async def test_ask_uses_explicit_device_and_finds_instructions() -> None:
    provider = FakeProvider()
    response = await _service(provider=provider).ask(
        AskRequest(question="Co z tego odzyskam?", device_id=10)
    )

    assert [(s.type, s.id) for s in response.sources] == [("device", 10), ("instruction", 100)]
    # Kategoria urządzenia "zasilacz ATX" z bazy wyzwala ostrzeżenie o zasilaczach impulsowych.
    assert any("325 V" in w for w in response.warnings)


async def test_ask_unknown_ids_are_ignored() -> None:
    response = await _service().ask(
        AskRequest(question="Co to jest?", component_id=999, device_id=999)
    )
    assert response.sources == []


async def test_ask_without_matches_says_no_data() -> None:
    provider = FakeProvider()
    response = await _service(provider=provider).ask(AskRequest(question="Jak lutować?"))

    assert response.sources == []
    assert "Brak pasujących danych w bazie." in provider.calls[0][-1]["content"]


async def test_ask_trims_history_and_searches_last_user_turn() -> None:
    provider = FakeProvider()
    request = AskRequest(
        question="A do czego go użyć?",
        history=[
            {"role": "user", "content": "Stare pytanie"},
            {"role": "assistant", "content": "Stara odpowiedź"},
            {"role": "user", "content": "Mam LM7805"},
            {"role": "assistant", "content": "To stabilizator."},
        ],
    )
    response = await _service(provider=provider, assistant_max_history_turns=2).ask(request)

    messages = provider.calls[0]
    assert [m["role"] for m in messages] == ["system", "user", "assistant", "user"]
    assert messages[1]["content"] == "Mam LM7805"
    assert ("component", 2) in [(s.type, s.id) for s in response.sources]


async def test_ask_without_knowledge_still_answers() -> None:
    service = AssistantService(_settings(), FakeProvider(), None)
    response = await service.ask(AskRequest(question="Do czego NE555?"))
    assert response.sources == []


async def test_ask_survives_knowledge_failure() -> None:
    provider = FakeProvider()
    service = _service(provider=provider, knowledge=BrokenKnowledge(components=[NE555]))
    response = await service.ask(AskRequest(question="Do czego NE555?"))

    assert response.answer == "Odpowiedź testowa."
    assert response.sources == []
    assert f"<{REFERENCE_TAG}>\nBrak pasujących danych" in provider.calls[0][-1]["content"]


async def test_ask_propagates_llm_errors() -> None:
    service = _service(provider=FakeProvider(error=LLMBusyError("zajęte", retry_after=5)))
    with pytest.raises(LLMBusyError):
        await service.ask(AskRequest(question="Do czego NE555?"))


async def test_ask_adds_warnings_from_question() -> None:
    response = await _service().ask(AskRequest(question="Jak wyjąć ogniwa Li-ion z laptopa?"))
    assert any("Li-ion" in w for w in response.warnings)
