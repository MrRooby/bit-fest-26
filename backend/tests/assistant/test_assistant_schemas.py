"""Testy schematów modułu asystenta."""

import pytest
from pydantic import ValidationError

from app.modules.assistant.schemas import (
    HARD_MAX_MESSAGE_CHARS,
    AskRequest,
    ScanContext,
    ScanDetectedItem,
)


def test_question_is_stripped() -> None:
    request = AskRequest(question="  Do czego służy NE555?  ")
    assert request.question == "Do czego służy NE555?"
    assert request.history == []


@pytest.mark.parametrize("question", ["", "   \n "])
def test_blank_question_is_rejected(question: str) -> None:
    with pytest.raises(ValidationError):
        AskRequest(question=question)


def test_too_long_question_is_rejected() -> None:
    with pytest.raises(ValidationError):
        AskRequest(question="a" * (HARD_MAX_MESSAGE_CHARS + 1))


def test_ids_must_be_positive() -> None:
    with pytest.raises(ValidationError):
        AskRequest(question="Co to?", component_id=0)


def test_alternating_history_is_accepted() -> None:
    request = AskRequest(
        question="A co z kondensatorami?",
        history=[
            {"role": "user", "content": "Co odzyskam z zasilacza ATX?"},
            {"role": "assistant", "content": "Tranzystory, diody, kondensatory."},
        ],
    )
    assert [turn.role for turn in request.history] == ["user", "assistant"]


@pytest.mark.parametrize(
    "roles",
    [
        ["assistant", "user"],
        ["user", "user"],
        ["user"],
        ["user", "assistant", "user"],
    ],
)
def test_malformed_history_is_rejected(roles: list[str]) -> None:
    history = [{"role": role, "content": "treść"} for role in roles]
    with pytest.raises(ValidationError):
        AskRequest(question="Pytanie", history=history)


def test_blank_history_message_is_rejected() -> None:
    with pytest.raises(ValidationError):
        AskRequest(
            question="Pytanie",
            history=[{"role": "user", "content": " "}, {"role": "assistant", "content": "x"}],
        )


def test_scan_context_accepts_extended_and_legacy_payloads() -> None:
    legacy = ScanContext(device_id=5, device_name="Router", part_numbers=["NE555"], summary="Opis")
    assert legacy.scan_type is None
    assert legacy.detected_items == []
    assert legacy.expected_items == []

    full = ScanContext(
        scan_type="pcb",
        device_id=5,
        device_name="Router",
        part_numbers=["NE555"],
        summary="Opis",
        detected_items=[
            ScanDetectedItem(
                name="Timer NE555",
                detail="NE555",
                category="układ scalony",
                quantity=2,
                verification="confirmed",
                component_id=1,
                function_description="Timer",
                reusability_note="Warto odzyskać",
                origin="detected",
            )
        ],
        expected_items=[ScanDetectedItem(name="Kondensator", origin="expected")],
    )
    assert full.scan_type == "pcb"
    assert len(full.detected_items) == 1
    assert full.detected_items[0].quantity == 2
    assert len(full.expected_items) == 1

    with pytest.raises(ValidationError):
        ScanContext(detected_items=[ScanDetectedItem(name=f"Part {i}") for i in range(31)])

    with pytest.raises(ValidationError):
        ScanDetectedItem(name="Bad", quantity=0)
