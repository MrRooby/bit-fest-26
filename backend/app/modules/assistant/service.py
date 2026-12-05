"""Orkiestracja asystenta: walidacja -> pre-lookup w bazie -> LLM -> źródła i ostrzeżenia."""

import logging
import re
from collections.abc import Sequence

import httpx
from pydantic import BaseModel, Field

from app.core.trust import TRUST_RANK_LABELS, trust_rank
from app.modules.assistant.ai.base import LLMProvider
from app.modules.assistant.ai.llm_provider import OpenAICompatibleLLMProvider
from app.modules.assistant.ai.prompts import build_messages, trim_history
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import (
    AssistantKnowledgeLookup,
    ComponentInfo,
    DeviceInfo,
    InstructionInfo,
    normalize_term,
)
from app.modules.assistant.schemas import (
    AskRequest,
    AskResponse,
    ChatTurn,
    SourceRef,
    StatusResponse,
)

logger = logging.getLogger(__name__)

MAX_SEARCH_TERMS = 6
MAX_COMPONENTS = 5
MAX_DEVICES = 3
MAX_INSTRUCTIONS = 3
MAX_DEVICE_COMPONENTS_LISTED = 15
MAX_DESCRIPTION_CHARS = 400
MAX_CONTEXT_CHARS = 6000


class AssistantError(Exception):
    """Bazowy błąd warstwy serwisowej asystenta."""


class AssistantDisabledError(AssistantError):
    """Moduł wyłączony albo brak klucza API."""


class AssistantValidationError(AssistantError):
    """Żądanie przekracza limity z konfiguracji."""


# --- Wyciąganie terminów do wyszukiwania -----------------------------------------------

_TOKEN_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9\-./]*[A-Za-z0-9]")
# Wartości z jednostką (230V, 100uF, 2.2k, 12mAh) to nie oznaczenia części.
_UNIT_VALUE_RE = re.compile(
    r"^\d+(?:[.,]\d+)?(?:v|vac|vdc|a|ma|mah|ah|w|kw|uf|nf|pf|mf|f|k|m|r|ohm|om|hz|khz|mhz|ghz|"
    r"mm|cm|m|g|kg|s|ms|c|x)?$",
    re.IGNORECASE,
)


def extract_search_terms(text: str, *, limit: int = MAX_SEARCH_TERMS) -> list[str]:
    """Wyciąga z tekstu kandydatów na oznaczenia części i modeli (np. NE555, SL-1200).

    Bierze tokeny zawierające jednocześnie literę i cyfrę, pomija wartości z jednostką.
    """
    terms: list[str] = []
    seen: set[str] = set()
    for match in _TOKEN_RE.finditer(text):
        token = match.group(0).strip(".-/")
        if len(token) < 3 or len(token) > 40:
            continue
        if not (re.search(r"[A-Za-z]", token) and re.search(r"\d", token)):
            continue
        if _UNIT_VALUE_RE.match(token):
            continue
        key = normalize_term(token)
        if key in seen:
            continue
        seen.add(key)
        terms.append(token)
        if len(terms) >= limit:
            break
    return terms


# --- Ostrzeżenia bezpieczeństwa ----------------------------------------------------------

SAFETY_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(r"230\s*v|220\s*v|napięci\w* sieciow|sieci\w* elektryczn|gniazdk", re.I),
        "Napięcie sieciowe 230 V zagraża życiu. Pracuj tylko przy urządzeniu odłączonym "
        "od gniazdka.",
    ),
    (
        re.compile(r"zasilacz\w* impulsow|\bsmps\b|\batx\b|zasilacz\w* komputer|ładowark|"
                   r"przetwornic", re.I),
        "Zasilacze impulsowe mają po stronie sieciowej kondensator naładowany do ok. 325 V DC, "
        "także po wyjęciu wtyczki. Rozładuj go przed dotykaniem płytki.",
    ),
    (
        re.compile(r"wysokonapięciow|wysokie\w* napięci|lamp\w* błyskow|flesz", re.I),
        "Kondensatory wysokonapięciowe (np. w lampach błyskowych) mogą długo trzymać groźny "
        "ładunek. Rozładuj je przez rezystor przed demontażem.",
    ),
    (
        re.compile(r"li-?ion|li-?po\b|lipo|litowo|18650|ogniw|powerbank", re.I),
        "Ogniwa Li-ion / Li-Po mogą się zapalić po przebiciu, zgnieceniu lub zwarciu. "
        "Nie przecinaj ich i nie lutuj bezpośrednio do ogniw.",
    ),
    (
        re.compile(r"mikrofal|magnetron|kineskop|\bcrt\b", re.I),
        "Mikrofalówki i kineskopy (CRT) zawierają elementy wysokiego napięcia groźne nawet "
        "po odłączeniu. Nie rozbieraj ich bez doświadczenia.",
    ),
    (
        re.compile(r"duż\w* prąd|wysoki\w* prąd|spawark|akumulator\w* samochod|"
                   r"akumulator\w* kwasow", re.I),
        "Duże prądy grożą poparzeniem i pożarem przy zwarciu. Zdejmij biżuterię, "
        "zabezpiecz zaciski i używaj bezpiecznika.",
    ),
)


def detect_safety_warnings(*texts: str | None) -> list[str]:
    """Deterministycznie wykrywa tematy wysokiego ryzyka i zwraca stałe ostrzeżenia."""
    joined = "\n".join(t for t in texts if t)
    return [message for pattern, message in SAFETY_RULES if pattern.search(joined)]


# --- Kontekst z bazy ------------------------------------------------------------------------


def _truncate(text: str | None, limit: int = MAX_DESCRIPTION_CHARS) -> str | None:
    if not text:
        return None
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _trust_label(trust_points: int) -> str:
    return f"ranga zaufania: {TRUST_RANK_LABELS[trust_rank(trust_points)]}"


def _component_title(c: ComponentInfo) -> str:
    return f"{c.part_number} — {c.name}" if c.name and c.name != c.part_number else c.part_number


class KnowledgeContext(BaseModel):
    """Rekordy z bazy przekazane modelowi jako dane referencyjne."""

    components: list[ComponentInfo] = Field(default_factory=list)
    devices: list[DeviceInfo] = Field(default_factory=list)
    instructions: list[InstructionInfo] = Field(default_factory=list)

    @property
    def is_empty(self) -> bool:
        return not (self.components or self.devices or self.instructions)

    def to_prompt_text(self) -> str | None:
        """Tekst bloku danych referencyjnych (z obcięciem do MAX_CONTEXT_CHARS)."""
        if self.is_empty:
            return None
        blocks: list[str] = []
        for c in self.components:
            lines = [f"[Komponent #{c.id}] {_component_title(c)}"]
            meta = [f"producent: {c.manufacturer}" if c.manufacturer else None,
                    f"kategoria: {c.category}" if c.category else None,
                    _trust_label(c.trust_points)]
            lines.append("; ".join(m for m in meta if m))
            if desc := _truncate(c.description):
                lines.append(f"Opis: {desc}")
            if c.manufacturer_doc_url:
                lines.append(f"Dokumentacja producenta: {c.manufacturer_doc_url}")
            if c.alldatasheet_url:
                lines.append(f"AllDatasheet (podgląd): {c.alldatasheet_url}")
            blocks.append("\n".join(lines))
        for d in self.devices:
            lines = [f"[Urządzenie #{d.id}] {d.manufacturer} {d.model}"]
            meta = [f"nazwy handlowe: {', '.join(d.trade_names)}" if d.trade_names else None,
                    f"kategoria: {d.category}" if d.category else None,
                    _trust_label(d.trust_points)]
            lines.append("; ".join(m for m in meta if m))
            if desc := _truncate(d.description):
                lines.append(f"Opis: {desc}")
            if d.manufacturer_doc_url:
                lines.append(f"Dokumentacja producenta: {d.manufacturer_doc_url}")
            if d.components:
                listed = ", ".join(
                    f"{dc.component.part_number} (#{dc.component.id}) x{dc.quantity}"
                    for dc in d.components[:MAX_DEVICE_COMPONENTS_LISTED]
                )
                more = len(d.components) - MAX_DEVICE_COMPONENTS_LISTED
                if more > 0:
                    listed += f" i {more} innych"
                lines.append(f"Znane podzespoły w bazie: {listed}")
            blocks.append("\n".join(lines))
        for i in self.instructions:
            lines = [f"[Instrukcja #{i.id}] {i.title}"]
            if i.component_ids:
                lines.append(
                    "Wymagane komponenty (id): " + ", ".join(str(x) for x in i.component_ids)
                )
            if excerpt := _truncate(i.content):
                lines.append(f"Fragment: {excerpt}")
            blocks.append("\n".join(lines))

        text = "\n\n".join(blocks)
        if len(text) > MAX_CONTEXT_CHARS:
            text = text[: MAX_CONTEXT_CHARS - 1].rstrip() + "…"
        return text

    def to_sources(self) -> list[SourceRef]:
        sources = [
            SourceRef(
                type="component",
                id=c.id,
                title=_component_title(c),
                url=c.manufacturer_doc_url or c.alldatasheet_url,
            )
            for c in self.components
        ]
        sources += [
            SourceRef(
                type="device",
                id=d.id,
                title=f"{d.manufacturer} {d.model}",
                url=d.manufacturer_doc_url,
            )
            for d in self.devices
        ]
        sources += [
            SourceRef(type="instruction", id=i.id, title=i.title) for i in self.instructions
        ]
        return sources


def _unique_by_id[T: (ComponentInfo, DeviceInfo, InstructionInfo)](items: Sequence[T]) -> list[T]:
    seen: set[int] = set()
    result: list[T] = []
    for item in items:
        if item.id not in seen:
            seen.add(item.id)
            result.append(item)
    return result


# --- Serwis ----------------------------------------------------------------------------------


class AssistantService:
    """Obsługuje pytania do asystenta. Provider i lookup są wstrzykiwane (singletony)."""

    def __init__(
        self,
        settings: AssistantSettings,
        provider: LLMProvider | None,
        knowledge: AssistantKnowledgeLookup | None = None,
    ) -> None:
        self._settings = settings
        self._provider = provider
        self._knowledge = knowledge

    @property
    def is_ready(self) -> bool:
        return self._settings.is_ready and self._provider is not None

    async def aclose(self) -> None:
        """Zwalnia zasoby providera LLM (wołać przy zamykaniu aplikacji)."""
        if self._provider is not None:
            await self._provider.aclose()

    def status(self) -> StatusResponse:
        return StatusResponse(
            enabled=self.is_ready,
            provider_type=self._settings.provider_type,
            max_question_chars=self._settings.assistant_max_question_chars,
        )

    async def lookup(self, request: AskRequest, history: Sequence[ChatTurn]) -> KnowledgeContext:
        """Pre-lookup w bazie. Awaria bazy nie blokuje odpowiedzi: wtedy brak kontekstu."""
        if self._knowledge is None:
            return KnowledgeContext()
        try:
            return await self._lookup(request, history)
        except Exception:
            logger.exception("Pre-lookup asystenta w bazie nie powiódł się.")
            return KnowledgeContext()

    async def _lookup(self, request: AskRequest, history: Sequence[ChatTurn]) -> KnowledgeContext:
        assert self._knowledge is not None
        kb = self._knowledge
        components: list[ComponentInfo] = []
        devices: list[DeviceInfo] = []

        if request.component_id is not None:
            if found := await kb.get_component(request.component_id):
                components.append(found)
        if request.device_id is not None:
            if found_device := await kb.get_device(request.device_id):
                devices.append(found_device)

        # Terminy z pytania, a w drugiej kolejności z ostatniego pytania w historii
        # (pytania typu "a do czego go użyć?" odnoszą się do poprzedniej wymiany).
        last_user = next((t.content for t in reversed(history) if t.role == "user"), "")
        search_text = f"{request.question}\n{last_user}"
        terms = extract_search_terms(search_text)
        if terms:
            components += await kb.search_components(terms, MAX_COMPONENTS)
        devices += await kb.search_devices(terms, MAX_DEVICES, text=search_text)

        components = _unique_by_id(components)[:MAX_COMPONENTS]
        devices = _unique_by_id(devices)[:MAX_DEVICES]

        component_ids = [c.id for c in components]
        for d in devices:
            component_ids += [dc.component.id for dc in d.components]
        instructions: list[InstructionInfo] = []
        if component_ids:
            unique_ids = list(dict.fromkeys(component_ids))
            instructions = await kb.find_instructions(unique_ids, MAX_INSTRUCTIONS)

        return KnowledgeContext(
            components=components,
            devices=devices,
            instructions=_unique_by_id(instructions)[:MAX_INSTRUCTIONS],
        )

    async def ask(self, request: AskRequest) -> AskResponse:
        """Odpowiada na pytanie. Wyjątki LLM (ai/base.py) przechodzą wyżej do routera."""
        if not self.is_ready or self._provider is None:
            raise AssistantDisabledError("Asystent AI jest wyłączony na tym serwerze.")

        max_chars = self._settings.assistant_max_question_chars
        if len(request.question) > max_chars:
            raise AssistantValidationError(f"Pytanie może mieć najwyżej {max_chars} znaków.")

        history = trim_history(
            request.history,
            max_turns=self._settings.assistant_max_history_turns,
            max_chars=self._settings.assistant_max_history_chars,
        )
        context = await self.lookup(request, history)
        reference_text = context.to_prompt_text()

        messages = build_messages(
            request.question, history=history, reference_context=reference_text
        )
        result = await self._provider.complete(messages)

        return AskResponse(
            answer=result.answer,
            sources=context.to_sources(),
            warnings=detect_safety_warnings(request.question, reference_text, result.answer),
            model=result.model,
        )


def create_assistant_service(
    settings: AssistantSettings,
    *,
    http_client: httpx.AsyncClient | None = None,
    knowledge: AssistantKnowledgeLookup | None = None,
) -> AssistantService:
    """Tworzy serwis asystenta raz na proces (w `lifespan` FastAPI).

    Gdy moduł jest wyłączony albo brakuje klucza API, provider nie powstaje, a serwis
    zgłasza `enabled=false` i odrzuca pytania; reszta backendu działa bez zmian.
    Zamknięcie: `await service.aclose()` przy wyłączaniu aplikacji.
    """
    provider: LLMProvider | None = None
    if settings.is_ready:
        provider = OpenAICompatibleLLMProvider(settings, http_client=http_client)
    elif settings.assistant_enabled:
        logger.warning("ASSISTANT_ENABLED=true, ale brak LLM_API_KEY: asystent pozostaje wyłączony.")
    return AssistantService(settings, provider, knowledge)
