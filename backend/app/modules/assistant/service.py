"""Orkiestracja asystenta: walidacja -> pre-lookup w bazie -> LLM -> źródła i ostrzeżenia."""

import asyncio
import logging
import re
from collections.abc import Awaitable, Sequence
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, Field

from app.core.trust import TRUST_RANK_LABELS, trust_rank
from app.modules.assistant.ai.base import LLMProvider
from app.modules.assistant.ai.llm_provider import OpenAICompatibleLLMProvider
from app.modules.assistant.ai.prompts import SCAN_SECTION_HEADER, build_messages, trim_history
from app.modules.assistant.config import AssistantSettings
from app.modules.assistant.knowledge import (
    AssistantKnowledgeLookup,
    BuildableProjectInfo,
    HybridKnowledgeLookup,
    HybridSearchResult,
    ComponentInfo,
    DeviceInfo,
    InstructionInfo,
    InventoryKnowledgeLookup,
    RecordsByIdLookup,
    UserInventorySummary,
    normalize_term,
)
from app.modules.assistant.search_terms import (
    GeneralTerms,
    extract_general_terms,
    question_mentions_inventory,
)
from app.modules.assistant.schemas import (
    AskRequest,
    AskResponse,
    ChatTurn,
    ScanContext,
    ScanDetectedItem,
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
_WORD_RE = re.compile(r"[A-Za-z0-9]+")
_TWO_WORD_PREFIX_RE = re.compile(r"^(?:[A-Za-z]{2,6}|[0-9]{1,2}[A-Za-z]{1,4})$")
_TWO_WORD_SUFFIX_RE = re.compile(r"^\d{2,5}[A-Za-z0-9]{0,4}$")
_TWO_WORD_STOPWORDS = frozenset(
    {"na", "do", "po", "od", "za", "we", "ze", "ku", "nr", "no", "id", "ok", "pin"}
)
# Wartości z jednostką (230V, 100uF, 2.2k, 12mAh) to nie oznaczenia części.
_UNIT_VALUE_RE = re.compile(
    r"^\d+(?:[.,]\d+)?(?:v|vac|vdc|a|ma|mah|ah|w|kw|uf|nf|pf|mf|f|k|m|r|ohm|om|hz|khz|mhz|ghz|"
    r"mm|cm|g|kg|s|ms|c|x)?$",
    re.IGNORECASE,
)


def _is_valid_two_word_part(prefix: str, suffix: str) -> bool:
    if not (_TWO_WORD_PREFIX_RE.match(prefix) and _TWO_WORD_SUFFIX_RE.match(suffix)):
        return False
    if prefix.lower() in _TWO_WORD_STOPWORDS:
        return False
    if prefix.isalpha() and len(prefix) > 3 and sum(ch.isupper() for ch in prefix) <= 1:
        return False
    if any(ch.isalpha() for ch in suffix) and _UNIT_VALUE_RE.match(suffix):
        return False
    return True


def extract_search_terms(text: str, *, limit: int = MAX_SEARCH_TERMS) -> list[str]:
    """Wyciąga z tekstu kandydatów na oznaczenia części i modeli (np. NE555, NE 555, SL-1200).

    Bierze tokeny zawierające jednocześnie literę i cyfrę (oraz dwuwyrazowe oznaczenia
    typu ``NE 555``), pomija wartości z jednostką.
    """
    candidates: list[tuple[int, str]] = []
    two_word_spans: list[tuple[int, int]] = []
    words = list(_WORD_RE.finditer(text))
    for first, second in zip(words, words[1:]):
        gap = text[first.end() : second.start()]
        if not gap or any(ch not in " \t" for ch in gap):
            continue
        prefix, suffix = first.group(0), second.group(0)
        if not _is_valid_two_word_part(prefix, suffix):
            continue
        combined = f"{prefix}{suffix}"
        if 3 <= len(combined) <= 40 and not _UNIT_VALUE_RE.match(combined):
            two_word_spans.append((first.start(), second.end()))
            candidates.append((first.start(), combined))

    for match in _TOKEN_RE.finditer(text):
        start, end = match.start(), match.end()
        if any(span_start <= start and end <= span_end for span_start, span_end in two_word_spans):
            continue
        token = match.group(0).strip(".-/")
        if len(token) < 3 or len(token) > 40:
            continue
        if not (re.search(r"[A-Za-z]", token) and re.search(r"\d", token)):
            continue
        if _UNIT_VALUE_RE.match(token):
            continue
        candidates.append((start, token))

    candidates.sort(key=lambda item: item[0])
    terms: list[str] = []
    seen: set[str] = set()
    for _, token in candidates:
        key = normalize_term(token)
        if key in seen:
            continue
        seen.add(key)
        terms.append(token)
        if len(terms) >= limit:
            break
    return terms


# --- Ostrzeżenia bezpieczeństwa ----------------------------------------------------------


@dataclass(frozen=True)
class _SafetyRule:
    message: str
    pattern: re.Pattern[str]
    conditional_pattern: re.Pattern[str] | None = None
    exclude_if_present: re.Pattern[str] | None = None
    unless_also_present: re.Pattern[str] | None = None
    # Gdy ustawione, `pattern` liczy się tylko razem z tym wzorcem (np. "spuchnięty" + "ogniwo").
    requires: re.Pattern[str] | None = None

    def matches(self, text: str) -> bool:
        if self.requires is not None and not self.requires.search(text):
            return False
        if self.pattern.search(text):
            return True
        if self.conditional_pattern and self.conditional_pattern.search(text):
            excluded = bool(self.exclude_if_present and self.exclude_if_present.search(text))
            overridden = bool(self.unless_also_present and self.unless_also_present.search(text))
            return not excluded or overridden
        return False


_MAINS_VOLTAGE_RE = re.compile(
    r"\b(?:230|220|240|400|110|120)\s*v(?:ac)?\b|napięci\w* sieciow|sieci\w* elektryczn|gniazdk",
    re.I,
)
_LOW_VOLTAGE_CONVERTER_RE = re.compile(
    r"step-?down|\bbuck\b|\bboost\b|step-?up|\b(?:3[.,]3|5|9|12|15|24)\s*v\b|"
    r"lm2596|xl4015|mt3608",
    re.I,
)
_CONVERTER_MAINS_OVERRIDE_RE = re.compile(
    r"\b(?:230|220|240|400|110|120)\s*v(?:ac)?\b|sieciow|gniazdk|\bac\b|wysok\w* napięci",
    re.I,
)

SAFETY_RULES: tuple[_SafetyRule, ...] = (
    _SafetyRule(
        message=(
            "Napięcie sieciowe 230 V zagraża życiu. Pracuj tylko przy urządzeniu odłączonym "
            "od gniazdka."
        ),
        pattern=_MAINS_VOLTAGE_RE,
    ),
    _SafetyRule(
        message=(
            "Zasilacze impulsowe mają po stronie sieciowej kondensator naładowany do ok. 325 V DC, "
            "także po wyjęciu wtyczki. Rozładuj go przed dotykaniem płytki."
        ),
        pattern=re.compile(
            r"zasilacz\w* impulsow|\bsmps\b|\batx\b|zasilacz\w* komputer|ładowark", re.I
        ),
        conditional_pattern=re.compile(r"przetwornic", re.I),
        exclude_if_present=_LOW_VOLTAGE_CONVERTER_RE,
        unless_also_present=_CONVERTER_MAINS_OVERRIDE_RE,
    ),
    _SafetyRule(
        message=(
            "Kondensatory wysokonapięciowe (np. w lampach błyskowych) mogą długo trzymać groźny "
            "ładunek. Rozładuj je przez rezystor przed demontażem."
        ),
        pattern=re.compile(r"wysokonapięciow|wysokie\w* napięci|lamp\w* błyskow|flesz", re.I),
    ),
    _SafetyRule(
        message=(
            "Ogniwa Li-ion / Li-Po mogą się zapalić po przebiciu, zgnieceniu lub zwarciu. "
            "Nie przecinaj ich i nie lutuj bezpośrednio do ogniw."
        ),
        pattern=re.compile(
            r"li-?ion|li-?po\b|lipo|litow|lifepo4|\b18650\b|\b21700\b|powerbank", re.I
        ),
        conditional_pattern=re.compile(r"ogniw", re.I),
        exclude_if_present=re.compile(r"peltier|fotowoltaiczn|słoneczn", re.I),
    ),
    _SafetyRule(
        message=(
            "Spuchnięte lub uszkodzone ogniwo grozi pożarem. Nie przekłuwaj, nie ładuj i nie "
            "rozbieraj go; odłóż na niepalne podłoże i oddaj do punktu zbiórki."
        ),
        pattern=re.compile(r"spuchnię\w*|spuchł\w*|wybrzuszon\w*|napuchnię\w*", re.I),
        requires=re.compile(
            r"ogniw|akumulator|bateri|li-?ion|li-?po|lipo|\b18650\b|powerbank|\bbaterk", re.I
        ),
    ),
    _SafetyRule(
        message=(
            "Mikrofalówki i kineskopy (CRT) zawierają elementy wysokiego napięcia groźne nawet "
            "po odłączeniu. Nie rozbieraj ich bez doświadczenia."
        ),
        pattern=re.compile(r"mikrofal|magnetron|kineskop|\bcrt\b", re.I),
    ),
    _SafetyRule(
        message=(
            "Duże prądy grożą poparzeniem i pożarem przy zwarciu. Zdejmij biżuterię, "
            "zabezpiecz zaciski i używaj bezpiecznika."
        ),
        pattern=re.compile(
            r"duż\w* prąd|wysoki\w* prąd|spawark|akumulator\w* samochod|akumulator\w* kwasow",
            re.I,
        ),
    ),
)


def detect_safety_warnings(*texts: str | None) -> list[str]:
    """Deterministycznie wykrywa tematy wysokiego ryzyka i zwraca stałe ostrzeżenia."""
    joined = "\n".join(t for t in texts if t)
    return [rule.message for rule in SAFETY_RULES if rule.matches(joined)]


# --- Kontekst z bazy ------------------------------------------------------------------------


def _single_line(text: str | None) -> str:
    """Usuwa znaki nowej linii i zbędne białe znaki z metadanych DB."""
    return " ".join(text.split()) if text else ""


def _sanitize_http_url(url: str | None) -> str | None:
    """Akceptuje wyłącznie bezpieczne adresy http/https z niepustym hostem i bez znaków sterujących."""
    if not url:
        return None
    cleaned = url.strip()
    if not cleaned or any(ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        return None
    return cleaned


def _truncate(text: str | None, limit: int = MAX_DESCRIPTION_CHARS) -> str | None:
    if not text:
        return None
    text = _single_line(text)
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _trust_label(trust_points: int) -> str:
    return f"ranga zaufania: {TRUST_RANK_LABELS[trust_rank(trust_points)]}"


def _component_title(c: ComponentInfo) -> str:
    part_number = _single_line(c.part_number)
    name = _single_line(c.name)
    return f"{part_number} — {name}" if name and name != part_number else part_number


def _format_inventory_project(
    proj: BuildableProjectInfo, *, section_header: str | None = None
) -> tuple[str, SourceRef]:
    title = _single_line(proj.title)
    lines = [section_header] if section_header else []
    lines.append(f"[Instrukcja #{proj.instruction_id}] {title}")
    if excerpt := _truncate(proj.content):
        lines.append(f"Opis: {excerpt}")
    if proj.missing_components:
        missing_parts: list[str] = []
        for mc in proj.missing_components:
            mc_pn = _single_line(mc.part_number)
            mc_name = _truncate(mc.name, 80)
            mc_label = f"{mc_pn} — {mc_name}" if mc_name and mc_name != mc_pn else mc_pn
            part_str = (
                f"{mc_label}: brakuje {mc.missing_qty} "
                f"(masz {mc.owned_qty}/{mc.required_qty})"
            )
            extras: list[str] = []
            if mc.public_holders_count > 0:
                extras.append(f"publiczni posiadacze: {mc.public_holders_count}")
            if mc.active_listings_count > 0:
                extras.append(f"aktywne ogłoszenia: {mc.active_listings_count}")
            if extras:
                part_str += f" [{', '.join(extras)}]"
            missing_parts.append(part_str)
        lines.append("Brakujące części: " + "; ".join(missing_parts))
    return (
        "\n".join(lines),
        SourceRef(type="instruction", id=proj.instruction_id, title=title, url=None),
    )


def _append_inventory_entries(
    entries: list[tuple[str, SourceRef | None]], inventory: UserInventorySummary
) -> None:
    if inventory.items:
        item_lines = ["[Zapas użytkownika]"]
        for item in inventory.items:
            pn = _single_line(item.part_number)
            name = _truncate(item.name, 120) or ""
            label = f"{pn} — {name}" if name and name != pn else pn
            line = f"- {label} x{item.quantity}"
            if from_dev := _truncate(item.from_device, 80):
                line += f" (z: {from_dev})"
            item_lines.append(line)
        entries.append(("\n".join(item_lines), None))

    for section_header, projects in (
        ("[Projekty wykonalne w 100%]", inventory.buildable_100),
        ("[Projekty z brakiem 1–2 części]", inventory.almost_buildable),
    ):
        for idx, proj in enumerate(projects):
            entries.append(
                _format_inventory_project(
                    proj, section_header=section_header if idx == 0 else None
                )
            )


class KnowledgeContext(BaseModel):
    """Rekordy z bazy przekazane modelowi jako dane referencyjne."""

    components: list[ComponentInfo] = Field(default_factory=list)
    devices: list[DeviceInfo] = Field(default_factory=list)
    instructions: list[InstructionInfo] = Field(default_factory=list)
    inventory: UserInventorySummary | None = None

    @property
    def is_empty(self) -> bool:
        has_inventory = bool(
            self.inventory
            and (
                self.inventory.items
                or self.inventory.buildable_100
                or self.inventory.almost_buildable
            )
        )
        return not (self.components or self.devices or self.instructions or has_inventory)

    def build_prompt_and_sources(self) -> tuple[str | None, list[SourceRef]]:
        """Buduje tekst kontekstu (<= MAX_CONTEXT_CHARS) i dokładnie odpowiadające mu źródła."""
        if self.is_empty:
            return None, []

        entries: list[tuple[str, SourceRef | None]] = []
        for c in self.components:
            title = _component_title(c)
            lines = [f"[Komponent #{c.id}] {title}"]
            meta = [
                f"producent: {_single_line(c.manufacturer)}" if _single_line(c.manufacturer) else None,
                f"kategoria: {_single_line(c.category)}" if _single_line(c.category) else None,
                _trust_label(c.trust_points),
            ]
            lines.append("; ".join(m for m in meta if m))
            if desc := _truncate(c.description):
                lines.append(f"Opis: {desc}")
            doc_url = _sanitize_http_url(c.manufacturer_doc_url)
            ads_url = _sanitize_http_url(c.alldatasheet_url)
            if doc_url:
                lines.append(f"Dokumentacja producenta: {doc_url}")
            if ads_url:
                lines.append(f"AllDatasheet (podgląd): {ads_url}")
            entries.append(
                (
                    "\n".join(lines),
                    SourceRef(type="component", id=c.id, title=title, url=doc_url or ads_url),
                )
            )

        for d in self.devices:
            title = _single_line(f"{d.manufacturer} {d.model}")
            lines = [f"[Urządzenie #{d.id}] {title}"]
            trade_names = ", ".join(
                clean for t in d.trade_names if (clean := _single_line(t))
            )
            meta = [
                f"nazwy handlowe: {trade_names}" if trade_names else None,
                f"kategoria: {_single_line(d.category)}" if _single_line(d.category) else None,
                _trust_label(d.trust_points),
            ]
            lines.append("; ".join(m for m in meta if m))
            if desc := _truncate(d.description):
                lines.append(f"Opis: {desc}")
            doc_url = _sanitize_http_url(d.manufacturer_doc_url)
            if doc_url:
                lines.append(f"Dokumentacja producenta: {doc_url}")
            if d.components:
                listed = ", ".join(
                    f"{_single_line(dc.component.part_number)} (#{dc.component.id}) x{dc.quantity}"
                    for dc in d.components[:MAX_DEVICE_COMPONENTS_LISTED]
                )
                more = len(d.components) - MAX_DEVICE_COMPONENTS_LISTED
                if more > 0:
                    listed += f" i {more} innych"
                lines.append(f"Znane podzespoły w bazie: {listed}")
            entries.append(
                (
                    "\n".join(lines),
                    SourceRef(type="device", id=d.id, title=title, url=doc_url),
                )
            )

        for i in self.instructions:
            title = _single_line(i.title)
            lines = [f"[Instrukcja #{i.id}] {title}"]
            if i.component_ids:
                lines.append(
                    "Wymagane komponenty (id): " + ", ".join(str(x) for x in i.component_ids)
                )
            if excerpt := _truncate(i.content):
                lines.append(f"Fragment: {excerpt}")
            entries.append(
                ("\n".join(lines), SourceRef(type="instruction", id=i.id, title=title))
            )

        if self.inventory is not None:
            _append_inventory_entries(entries, self.inventory)

        kept_blocks: list[str] = []
        kept_sources: list[SourceRef] = []
        seen_sources: set[tuple[str, int]] = set()
        used_chars = 0
        for block, source in entries:
            sep_len = 2 if kept_blocks else 0
            if used_chars + sep_len + len(block) <= MAX_CONTEXT_CHARS:
                kept_blocks.append(block)
                if source is not None:
                    key = (source.type, source.id)
                    if key not in seen_sources:
                        seen_sources.add(key)
                        kept_sources.append(source)
                used_chars += sep_len + len(block)
                continue
            if not kept_blocks:
                kept_blocks.append(block[: MAX_CONTEXT_CHARS - 1].rstrip() + "…")
                if source is not None:
                    key = (source.type, source.id)
                    if key not in seen_sources:
                        seen_sources.add(key)
                        kept_sources.append(source)
            break

        return "\n\n".join(kept_blocks), kept_sources

    def to_prompt_text(self) -> str | None:
        """Tekst bloku danych referencyjnych (z obcięciem do MAX_CONTEXT_CHARS)."""
        text, _ = self.build_prompt_and_sources()
        return text

    def to_sources(self) -> list[SourceRef]:
        """Lista źródeł odpowiadająca wyłącznie rekordom mieszczącym się w budżecie kontekstu."""
        _, sources = self.build_prompt_and_sources()
        return sources


def _unique_by_id[T: (ComponentInfo, DeviceInfo, InstructionInfo)](items: Sequence[T]) -> list[T]:
    seen: set[int] = set()
    result: list[T] = []
    for item in items:
        if item.id not in seen:
            seen.add(item.id)
            result.append(item)
    return result


async def _gather_buckets(tasks: Sequence[tuple[str, Awaitable[Any]]]) -> dict[str, Any]:
    """Uruchamia zapytania równolegle; błąd jednego zapytania nie blokuje pozostałych."""
    results = await asyncio.gather(*(coro for _, coro in tasks), return_exceptions=True)
    buckets: dict[str, Any] = {}
    for (label, _), result in zip(tasks, results, strict=True):
        if isinstance(result, BaseException):
            logger.warning(
                "Zapytanie pre-lookup (%s) nie powiodło się: %s",
                label,
                result,
                exc_info=result,
            )
            continue
        buckets[label] = result
    return buckets


# --- Serwis ----------------------------------------------------------------------------------


def _scan_part_numbers(scan_context: ScanContext | None) -> list[str]:
    if scan_context is None:
        return []
    return list(dict.fromkeys(p.strip() for p in scan_context.part_numbers if p and p.strip()))


def _scan_component_ids(
    scan_context: ScanContext | None, *, exclude_id: int | None = None
) -> list[int]:
    if scan_context is None:
        return []
    ids: list[int] = []
    seen: set[int] = set()
    if exclude_id is not None:
        seen.add(exclude_id)
    for item in scan_context.detected_items:
        cid = item.component_id
        if cid is not None and cid not in seen:
            seen.add(cid)
            ids.append(cid)
            if len(ids) >= MAX_COMPONENTS:
                break
    return ids


async def _fetch_scan_components(kb: Any, ids: Sequence[int]) -> list[ComponentInfo]:
    if not ids:
        return []
    if isinstance(kb, RecordsByIdLookup):
        return await kb.get_components_by_ids(ids)
    results = await asyncio.gather(*(kb.get_component(cid) for cid in ids), return_exceptions=True)
    return [c for c in results if isinstance(c, ComponentInfo)]


def _format_scan_item_line(item: ScanDetectedItem) -> str | None:
    name = _single_line(item.name)
    if not name:
        return None
    head = f"{name} x{item.quantity}" if item.quantity > 1 else name
    if detail := _single_line(item.detail):
        head += f" ({detail})"
    meta: list[str] = []
    if category := _single_line(item.category):
        meta.append(f"kategoria: {category}")
    if verification := _single_line(item.verification):
        meta.append(f"weryfikacja: {verification}")
    if origin := _single_line(item.origin):
        meta.append(f"pochodzenie: {origin}")
    if func := _single_line(item.function_description):
        meta.append(f"funkcja: {func}")
    if reuse := _single_line(item.reusability_note):
        meta.append(f"odzysk: {reuse}")
    if meta:
        return f"  - {head} — {'; '.join(meta)}"
    return f"  - {head}"


def _format_scan_context(scan_context: ScanContext | None) -> str:
    if scan_context is None:
        return ""
    # Pola skanu pochodzą od klienta (odczyt VLM): jedna linia na pole, żeby nie dało się
    # podrobić w nich rekordu z bazy w rodzaju "[Komponent #1]".
    lines: list[str] = []
    if scan_context.scan_type == "pcb":
        lines.append("- Typ skanu: płytka PCB")
    elif scan_context.scan_type == "device":
        lines.append("- Typ skanu: urządzenie")
    if device_name := _single_line(scan_context.device_name):
        lines.append(f"- Rozpoznane urządzenie: {device_name}")
    if summary := _single_line(scan_context.summary):
        lines.append(f"- Opis ze skanu: {summary}")

    detected_lines = [
        line for item in scan_context.detected_items if (line := _format_scan_item_line(item))
    ]
    if detected_lines:
        lines.append("- Wykryte elementy:")
        lines.extend(detected_lines)

    expected_lines = [
        line for item in scan_context.expected_items if (line := _format_scan_item_line(item))
    ]
    if expected_lines:
        lines.append("- Spodziewane elementy w urządzeniu:")
        lines.extend(expected_lines)

    listed_parts = {
        normalize_term(clean)
        for item in (*scan_context.detected_items, *scan_context.expected_items)
        if item.detail and (clean := _single_line(item.detail))
    }
    extra_parts = [
        p
        for p in (_single_line(x) for x in _scan_part_numbers(scan_context))
        if p and normalize_term(p) not in listed_parts
    ]
    if extra_parts:
        lines.append(f"- Odczytane oznaczenia części: {', '.join(extra_parts)}")

    if not lines:
        return ""
    return f"{SCAN_SECTION_HEADER}\n" + "\n".join(lines)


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
    def settings(self) -> AssistantSettings:
        return self._settings

    @property
    def knowledge(self) -> AssistantKnowledgeLookup | None:
        return self._knowledge

    @property
    def is_ready(self) -> bool:
        return self._settings.is_ready and self._provider is not None

    async def aclose(self) -> None:
        """Zwalnia zasoby providera LLM (wołać przy zamykaniu aplikacji)."""
        if self._provider is not None:
            await self._provider.aclose()

    def status(self) -> StatusResponse:
        index = getattr(self._knowledge, "knowledge_index", None)
        index_status = index.status() if hasattr(index, "status") else None
        return StatusResponse(
            enabled=self.is_ready,
            provider_type=self._settings.provider_type,
            max_question_chars=self._settings.assistant_max_question_chars,
            knowledge_index=index_status,
        )

    async def lookup(
        self,
        request: AskRequest,
        history: Sequence[ChatTurn],
        *,
        user_id: int | None = None,
    ) -> KnowledgeContext:
        """Pre-lookup w bazie. Awaria bazy nie blokuje odpowiedzi: wtedy brak kontekstu."""
        if self._knowledge is None:
            return KnowledgeContext()
        try:
            return await self._lookup(request, history, user_id=user_id)
        except Exception:
            logger.exception("Pre-lookup asystenta w bazie nie powiódł się.")
            return KnowledgeContext()

    async def _lookup(
        self,
        request: AskRequest,
        history: Sequence[ChatTurn],
        *,
        user_id: int | None = None,
    ) -> KnowledgeContext:
        assert self._knowledge is not None
        kb = self._knowledge

        if isinstance(kb, HybridKnowledgeLookup):
            hybrid_context = await self._lookup_hybrid(request, history, user_id=user_id)
            if hybrid_context is not None:
                return hybrid_context

        # Ścieżka klasyczna (także gdy Warstwa B jest wyłączona albo niedostępna).
        # Priorytet dla bieżącego pytania; numery części z ostatniego pytania z historii
        # w uzupełnieniu, a słowa ogólne z historii tylko gdy bieżące pytanie nic nie znajdzie.
        question_only_terms = extract_search_terms(request.question)
        question_terms = list(
            dict.fromkeys([*question_only_terms, *_scan_part_numbers(request.scan_context)])
        )
        question_words = extract_general_terms(request.question)
        last_user = next((t.content for t in reversed(history) if t.role == "user"), "")
        history_terms = extract_search_terms(last_user) if last_user else []
        effective_device_id = request.device_id or (
            request.scan_context.device_id if request.scan_context else None
        )
        scan_component_ids = _scan_component_ids(
            request.scan_context, exclude_id=request.component_id
        )

        tasks: list[tuple[str, Awaitable[Any]]] = []
        if request.component_id is not None:
            tasks.append(("explicit_component", kb.get_component(request.component_id)))
        if scan_component_ids:
            tasks.append(("scan_id_components", _fetch_scan_components(kb, scan_component_ids)))
        if effective_device_id is not None:
            tasks.append(("explicit_device", kb.get_device(effective_device_id)))
        if question_terms or question_words:
            tasks.append(
                (
                    "question_components",
                    kb.search_components(
                        question_terms,
                        MAX_COMPONENTS,
                        stems=question_words.stems,
                        categories=question_words.categories,
                    ),
                )
            )
        tasks.append(
            (
                "question_devices",
                kb.search_devices(
                    question_terms,
                    MAX_DEVICES,
                    text=request.question,
                    stems=question_words.stems,
                ),
            )
        )
        if last_user:
            if history_terms:
                tasks.append(
                    ("history_components", kb.search_components(history_terms, MAX_COMPONENTS))
                )
            tasks.append(
                ("history_devices", kb.search_devices(history_terms, MAX_DEVICES, text=last_user))
            )
        if inventory_task := self._inventory_task(request, user_id):
            tasks.append(inventory_task)

        buckets = await _gather_buckets(tasks)

        raw_components: list[ComponentInfo] = []
        if explicit_c := buckets.get("explicit_component"):
            raw_components.append(explicit_c)
        if question_only_terms:
            raw_components.extend(buckets.get("question_components") or ())
            raw_components.extend(buckets.get("scan_id_components") or ())
        else:
            raw_components.extend(buckets.get("scan_id_components") or ())
            raw_components.extend(buckets.get("question_components") or ())
        raw_components.extend(buckets.get("history_components") or ())
        components = _unique_by_id(raw_components)[:MAX_COMPONENTS]

        raw_devices: list[DeviceInfo] = []
        if explicit_d := buckets.get("explicit_device"):
            raw_devices.append(explicit_d)
        raw_devices.extend(buckets.get("question_devices") or ())
        raw_devices.extend(buckets.get("history_devices") or ())
        devices = _unique_by_id(raw_devices)[:MAX_DEVICES]

        instructions = await self._find_instructions(components, devices, question_words.stems)

        if not (components or devices or instructions) and last_user:
            history_words = extract_general_terms(last_user)
            if history_words:
                components, devices, instructions = await self._lookup_by_words(
                    history_terms, history_words, last_user
                )

        return KnowledgeContext(
            components=components,
            devices=devices,
            instructions=instructions,
            inventory=buckets.get("user_inventory"),
        )

    def _inventory_task(
        self, request: AskRequest, user_id: int | None
    ) -> tuple[str, Awaitable[Any]] | None:
        kb = self._knowledge
        if (
            request.include_inventory
            and user_id is not None
            and isinstance(kb, InventoryKnowledgeLookup)
            and question_mentions_inventory(request.question)
        ):
            return ("user_inventory", kb.get_user_inventory_summary(user_id))
        return None

    async def _lookup_hybrid(
        self,
        request: AskRequest,
        history: Sequence[ChatTurn],
        *,
        user_id: int | None = None,
    ) -> KnowledgeContext | None:
        """Warstwa A + B. `None` = Warstwa B niedostępna, serwis użyje ścieżki klasycznej."""
        kb = self._knowledge
        assert isinstance(kb, HybridKnowledgeLookup)
        last_user = next((t.content for t in reversed(history) if t.role == "user"), None)

        async def run_hybrid() -> HybridSearchResult | None:
            return await kb.hybrid_search(
                request.question,
                history_question=last_user,
                max_components=MAX_COMPONENTS,
                max_devices=MAX_DEVICES,
                max_instructions=MAX_INSTRUCTIONS,
            )

        effective_device_id = request.device_id or (
            request.scan_context.device_id if request.scan_context else None
        )
        scan_parts = _scan_part_numbers(request.scan_context)
        scan_component_ids = _scan_component_ids(
            request.scan_context, exclude_id=request.component_id
        )

        tasks: list[tuple[str, Awaitable[Any]]] = [("hybrid", run_hybrid())]
        if request.component_id is not None:
            tasks.append(("explicit_component", kb.get_component(request.component_id)))  # type: ignore[attr-defined]
        if scan_component_ids:
            tasks.append(("scan_id_components", _fetch_scan_components(kb, scan_component_ids)))
        if effective_device_id is not None:
            tasks.append(("explicit_device", kb.get_device(effective_device_id)))  # type: ignore[attr-defined]
        if scan_parts:
            tasks.append(("scan_components", kb.search_components(scan_parts, MAX_COMPONENTS)))  # type: ignore[attr-defined]
        if inventory_task := self._inventory_task(request, user_id):
            tasks.append(inventory_task)
        buckets = await _gather_buckets(tasks)

        result: HybridSearchResult | None = buckets.get("hybrid")
        if result is None:
            return None
        components = [c for c in (buckets.get("explicit_component"),) if c]
        components = _unique_by_id(
            [
                *components,
                *(buckets.get("scan_id_components") or ()),
                *(buckets.get("scan_components") or ()),
                *result.components,
            ]
        )[:MAX_COMPONENTS]
        devices = [d for d in (buckets.get("explicit_device"),) if d]
        devices = _unique_by_id([*devices, *result.devices])[:MAX_DEVICES]
        extra_instructions: list[InstructionInfo] = []
        if scan_parts or scan_component_ids or effective_device_id is not None:
            extra_instructions = await self._find_instructions(components, devices, [])
        return KnowledgeContext(
            components=components,
            devices=devices,
            instructions=_unique_by_id([*result.instructions, *extra_instructions])[:MAX_INSTRUCTIONS],
            inventory=buckets.get("user_inventory"),
        )

    async def _lookup_by_words(
        self, terms: list[str], words: GeneralTerms, text: str
    ) -> tuple[list[ComponentInfo], list[DeviceInfo], list[InstructionInfo]]:
        """Wyszukiwanie po numerach części i słowach ogólnych jednego tekstu (np. z historii)."""
        assert self._knowledge is not None
        kb = self._knowledge
        buckets = await _gather_buckets(
            [
                (
                    "history_word_components",
                    kb.search_components(
                        terms, MAX_COMPONENTS, stems=words.stems, categories=words.categories
                    ),
                ),
                (
                    "history_word_devices",
                    kb.search_devices(terms, MAX_DEVICES, text=text, stems=words.stems),
                ),
            ]
        )
        components = _unique_by_id(buckets.get("history_word_components") or ())[:MAX_COMPONENTS]
        devices = _unique_by_id(buckets.get("history_word_devices") or ())[:MAX_DEVICES]
        instructions = await self._find_instructions(components, devices, words.stems)
        return components, devices, instructions

    async def _find_instructions(
        self,
        components: Sequence[ComponentInfo],
        devices: Sequence[DeviceInfo],
        stems: Sequence[str],
    ) -> list[InstructionInfo]:
        """Instrukcje po ID znalezionych komponentów (także z urządzeń) i po rdzeniach słów."""
        assert self._knowledge is not None
        component_ids = [c.id for c in components]
        for d in devices:
            component_ids.extend(dc.component.id for dc in d.components)
        unique_ids = list(dict.fromkeys(component_ids))
        if not unique_ids and not stems:
            return []
        try:
            found = await self._knowledge.find_instructions(
                unique_ids, MAX_INSTRUCTIONS, stems=stems
            )
        except Exception as exc:
            logger.warning(
                "Zapytanie pre-lookup (find_instructions) nie powiodło się: %s",
                exc,
                exc_info=exc,
            )
            return []
        return _unique_by_id(found)[:MAX_INSTRUCTIONS]

    async def ask(self, request: AskRequest, *, user_id: int | None = None) -> AskResponse:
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
        last_user = next((t.content for t in reversed(history) if t.role == "user"), None)
        context = await self.lookup(request, history, user_id=user_id)
        reference_text, _ = context.build_prompt_and_sources()
        # Sekcja skanu przed rekordami z bazy; pusty kontekst z bazy (None) nie może trafić
        # do promptu jako tekst "None".
        scan_header = _format_scan_context(request.scan_context)
        reference_text = "\n\n".join(p for p in (scan_header, reference_text) if p) or None

        messages = build_messages(
            request.question, history=history, reference_context=reference_text
        )
        result = await self._provider.complete(messages)
        logger.info(
            "Odpowiedź LLM: model=%s finish_reason=%s prompt_tokens=%s "
            "completion_tokens=%s total_tokens=%s",
            result.model,
            result.finish_reason,
            result.usage.prompt_tokens,
            result.usage.completion_tokens,
            result.usage.total_tokens,
        )

        return AskResponse(
            answer=result.answer,
            sources=[],
            warnings=detect_safety_warnings(
                request.question, last_user, reference_text, result.answer
            ),
            model=result.model,
        )


def create_assistant_service(
    settings: AssistantSettings,
    *,
    http_client: httpx.AsyncClient | None = None,
    knowledge: AssistantKnowledgeLookup | None = None,
) -> AssistantService:
    """Tworzy serwis asystenta raz na proces (w `lifespan` FastAPI).

    Gdy moduł jest wyłączony albo brakuje klucza API (dla chmury), provider nie powstaje,
    a serwis zgłasza `enabled=false` i odrzuca pytania; reszta backendu działa bez zmian.
    Zamknięcie: `await service.aclose()` przy wyłączaniu aplikacji.
    """
    provider: LLMProvider | None = None
    if settings.is_ready:
        provider = OpenAICompatibleLLMProvider(settings, http_client=http_client)
    elif settings.assistant_enabled:
        logger.warning("ASSISTANT_ENABLED=true, ale brak LLM_API_KEY: asystent pozostaje wyłączony.")
    return AssistantService(settings, provider, knowledge)
