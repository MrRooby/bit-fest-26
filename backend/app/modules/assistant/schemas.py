"""Schematy Pydantic v2 modułu asystenta Q&A."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.knowledge_index.indexer import KnowledgeIndexStatus

# Twarde górne limity chroniące przed ogromnymi żądaniami jeszcze przed walidacją
# względem ustawień (ASSISTANT_MAX_QUESTION_CHARS, ASSISTANT_MAX_HISTORY_*).
HARD_MAX_MESSAGE_CHARS = 8000
HARD_MAX_HISTORY_TURNS = 40

ChatRole = Literal["user", "assistant"]
SourceType = Literal["component", "device", "instruction", "inventory_item"]


def _strip_required(value: str) -> str:
    text = value.strip()
    if not text:
        raise ValueError("Treść nie może być pusta.")
    return text


class ChatTurn(BaseModel):
    """Jedna wiadomość z krótkiej historii rozmowy przekazywanej przez aplikację."""

    role: ChatRole
    content: str = Field(max_length=HARD_MAX_MESSAGE_CHARS)

    @field_validator("content")
    @classmethod
    def _strip_content(cls, value: str) -> str:
        return _strip_required(value)


# Limit długości jednego oznaczenia ze skanu. Dłuższe są przycinane, a nie odrzucane,
# żeby starsze wersje aplikacji (wysyłające surowy nadruk) nie dostawały błędu 422.
MAX_SCAN_PART_NUMBER_CHARS = 80


class ScanDetectedItem(BaseModel):
    """Pojedynczy wykryty lub oczekiwany element ze skanu VLM/bazy."""

    name: str = Field(max_length=150)
    detail: str | None = Field(default=None, max_length=80)
    category: str | None = Field(default=None, max_length=80)
    quantity: int = Field(default=1, ge=1)
    verification: str | None = Field(default=None, max_length=30)
    component_id: int | None = Field(default=None, ge=1)
    function_description: str | None = Field(default=None, max_length=300)
    reusability_note: str | None = Field(default=None, max_length=300)
    origin: str | None = Field(default=None, max_length=20)


class ScanContext(BaseModel):
    """Opcjonalny kontekst ostatniego skanu VLM przekazywany z ekranu skanera do czatu."""

    scan_type: Literal["pcb", "device"] | None = None
    device_id: int | None = Field(default=None, ge=1)
    device_name: str | None = Field(default=None, max_length=200)
    part_numbers: list[str] = Field(default_factory=list, max_length=20)
    summary: str | None = Field(default=None, max_length=500)
    detected_items: list[ScanDetectedItem] = Field(default_factory=list, max_length=30)
    expected_items: list[ScanDetectedItem] = Field(default_factory=list, max_length=20)

    @field_validator("part_numbers")
    @classmethod
    def _truncate_part_numbers(cls, value: list[str]) -> list[str]:
        return [item.strip()[:MAX_SCAN_PART_NUMBER_CHARS] for item in value]


class AskRequest(BaseModel):
    """Pytanie użytkownika z opcjonalnym kontekstem bieżącego ekranu i historią."""

    question: str = Field(max_length=HARD_MAX_MESSAGE_CHARS)
    component_id: int | None = Field(default=None, ge=1)
    device_id: int | None = Field(default=None, ge=1)
    include_inventory: bool = False
    scan_context: ScanContext | None = None
    history: list[ChatTurn] = Field(default_factory=list, max_length=HARD_MAX_HISTORY_TURNS)

    @field_validator("question")
    @classmethod
    def _strip_question(cls, value: str) -> str:
        return _strip_required(value)

    @model_validator(mode="after")
    def _check_history_order(self) -> "AskRequest":
        # Historia to pary pytanie-odpowiedź: zaczyna się od "user", kończy na "assistant",
        # role się przeplatają. Część szablonów czatu (np. Mistral) wymaga tej kolejności.
        for index, turn in enumerate(self.history):
            expected = "user" if index % 2 == 0 else "assistant"
            if turn.role != expected:
                raise ValueError(
                    "Historia musi naprzemiennie zawierać wiadomości 'user' i 'assistant', "
                    "zaczynając od 'user'."
                )
        if self.history and self.history[-1].role != "assistant":
            raise ValueError("Historia musi kończyć się odpowiedzią 'assistant'.")
        return self


class SourceRef(BaseModel):
    """Rekord z bazy Elektroświadomości użyty jako kontekst odpowiedzi."""

    type: SourceType
    id: int = Field(ge=1)
    title: str
    url: str | None = None


class AskResponse(BaseModel):
    """Odpowiedź asystenta dla aplikacji mobilnej."""

    answer: str
    sources: list[SourceRef] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    model: str


class StatusResponse(BaseModel):
    """Stan modułu asystenta dla aplikacji (czy pokazywać czat)."""

    enabled: bool
    provider_type: Literal["cloud", "local"]
    max_question_chars: int
    # Stan wspólnego indeksu wiedzy; pomijany w odpowiedzi, gdy indeks nie działa.
    knowledge_index: KnowledgeIndexStatus | None = None


class LLMUsage(BaseModel):
    """Zużycie tokenów zwrócone przez API (jeśli serwer je podaje)."""

    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None


class LLMResult(BaseModel):
    """Oczyszczona odpowiedź modelu LLM."""

    answer: str
    model: str
    finish_reason: str | None = None
    usage: LLMUsage = Field(default_factory=LLMUsage)
