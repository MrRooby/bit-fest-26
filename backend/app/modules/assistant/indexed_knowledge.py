"""Cienki adapter asystenta na wspólny indeks wiedzy (`app.core.knowledge_index`).

- Warstwa A zastępuje `REGEXP_REPLACE` w SQL przy numerach części i nazwach urządzeń.
- Warstwa B (gdy gotowa) daje wyszukiwanie semantyczne PL <-> EN (`hybrid_search`).
- Pełne rekordy zawsze pobiera bazowy lookup po `PRIMARY KEY` (`WHERE id IN (...)`).
- Gdy Warstwa A jeszcze się ładuje, wszystko idzie do bazowego lookupu (jak dawniej).
"""

from __future__ import annotations

import logging
import re
from collections.abc import Sequence
from typing import Any

from app.core.knowledge_index.embeddings import EmbeddingError
from app.core.knowledge_index.indexer import KnowledgeIndex
from app.modules.assistant.knowledge import (
    ComponentInfo,
    DeviceInfo,
    HybridSearchResult,
    InstructionInfo,
    InventoryKnowledgeLookup,
    RecordsByIdLookup,
    UserInventorySummary,
)
from app.modules.assistant.service import extract_search_terms

logger = logging.getLogger(__name__)

# Krótkie pytanie z historią ("a jak go wylutować?") łączymy z poprzednim pytaniem.
SHORT_QUESTION_WORDS = 6
_WORD_RE = re.compile(r"\w+")


def _unique_by_id[T: (ComponentInfo, DeviceInfo, InstructionInfo)](items: Sequence[T]) -> list[T]:
    seen: set[int] = set()
    out: list[T] = []
    for item in items:
        if item.id not in seen:
            seen.add(item.id)
            out.append(item)
    return out


def build_semantic_query(question: str, history_question: str | None) -> str:
    """Tekst do embeddingu: pytanie, a krótkie pytanie-kontynuacja razem z poprzednim."""
    question = question.strip()
    if history_question and len(_WORD_RE.findall(question)) <= SHORT_QUESTION_WORDS:
        return f"{history_question.strip()}\n{question}"
    return question


class IndexedKnowledgeLookup:
    """`AssistantKnowledgeLookup` + `HybridKnowledgeLookup` na Warstwie A i B."""

    def __init__(self, base: Any, knowledge_index: KnowledgeIndex) -> None:
        if not isinstance(base, RecordsByIdLookup):
            raise TypeError("Bazowy lookup musi umieć pobierać rekordy po ID.")
        self._base = base
        self.knowledge_index = knowledge_index

    @property
    def base(self) -> Any:
        return self._base

    async def aclose(self) -> None:
        if hasattr(self._base, "aclose"):
            await self._base.aclose()

    # --- Delegacja --------------------------------------------------------------------

    async def get_component(self, component_id: int) -> ComponentInfo | None:
        return await self._base.get_component(component_id)

    async def get_device(self, device_id: int) -> DeviceInfo | None:
        return await self._base.get_device(device_id)

    async def get_components_by_ids(self, ids: Sequence[int]) -> list[ComponentInfo]:
        return await self._base.get_components_by_ids(ids)

    async def get_devices_by_ids(self, ids: Sequence[int]) -> list[DeviceInfo]:
        return await self._base.get_devices_by_ids(ids)

    async def get_instructions_by_ids(self, ids: Sequence[int]) -> list[InstructionInfo]:
        return await self._base.get_instructions_by_ids(ids)

    async def find_instructions(
        self, component_ids: Sequence[int], limit: int, *, stems: Sequence[str] = ()
    ) -> list[InstructionInfo]:
        return await self._base.find_instructions(component_ids, limit, stems=stems)

    # --- Warstwa A zamiast REGEXP_REPLACE ---------------------------------------------

    async def search_components(
        self,
        terms: Sequence[str],
        limit: int,
        *,
        stems: Sequence[str] = (),
        categories: Sequence[str] = (),
    ) -> list[ComponentInfo]:
        index = self.knowledge_index
        if not index.symbolic_ready:
            return await self._base.search_components(
                terms, limit, stems=stems, categories=categories
            )
        ids = index.symbolic.find_components_by_symbols(terms, limit)
        found = await self._base.get_components_by_ids(ids) if ids else []
        if len(found) < limit and (stems or categories):
            # Słowa ogólne nadal w SQL (LIKE po kategorii/nazwie/opisie), już bez terminów.
            found += await self._base.search_components(
                (), limit, stems=stems, categories=categories
            )
        return _unique_by_id(found)[: max(0, limit)]

    async def search_devices(
        self, terms: Sequence[str], limit: int, *, text: str = "", stems: Sequence[str] = ()
    ) -> list[DeviceInfo]:
        index = self.knowledge_index
        if not index.symbolic_ready:
            return await self._base.search_devices(terms, limit, text=text, stems=stems)
        ids = index.symbolic.find_devices_in_text(text, terms, limit)
        found = await self._base.get_devices_by_ids(ids) if ids else []
        if len(found) < limit and stems:
            found += await self._base.search_devices((), limit, text="", stems=stems)
        return _unique_by_id(found)[: max(0, limit)]

    # --- Warstwa A + B ----------------------------------------------------------------

    async def hybrid_search(
        self,
        question: str,
        *,
        history_question: str | None = None,
        max_components: int,
        max_devices: int,
        max_instructions: int,
    ) -> HybridSearchResult | None:
        """Najpierw trafienia symboliczne (Warstwa A), potem semantyczne (Warstwa B).

        Zwraca `None`, gdy Warstwa B jest niedostępna albo dostawca embeddingów zawiódł
        (serwis wraca wtedy do ścieżki klasycznej). Pusty wynik oznacza, że w bazie nie ma
        nic powyżej progu podobieństwa: wtedy do modelu nie trafia żaden kontekst.
        """
        index = self.knowledge_index
        if not (index.symbolic_ready and index.semantic_ready):
            return None
        symbolic = index.symbolic

        terms = extract_search_terms(question)
        history_terms = extract_search_terms(history_question) if history_question else []
        symbol_components = symbolic.find_components_by_symbols(
            [*terms, *history_terms], max_components
        )
        symbol_devices = symbolic.find_devices_in_text(question, terms, max_devices)
        if history_question and len(symbol_devices) < max_devices:
            symbol_devices += symbolic.find_devices_in_text(
                history_question, history_terms, max_devices
            )

        query = build_semantic_query(question, history_question)
        try:
            hits = await index.semantic_search(query)
        except EmbeddingError as exc:
            logger.warning("Wyszukiwanie semantyczne niedostępne (%s): %s", type(exc).__name__, exc)
            return None

        semantic: dict[str, list[int]] = {"component": [], "device": [], "instruction": []}
        for hit in hits:
            semantic[hit.item_type].append(hit.item_id)

        component_ids = list(dict.fromkeys([*symbol_components, *semantic["component"]]))
        component_ids = component_ids[:max_components]
        device_ids = list(dict.fromkeys([*symbol_devices, *semantic["device"]]))[:max_devices]

        # Rozwinięcie po relacjach: instrukcje z komponentami trafionymi symbolicznie,
        # potem semantyczne, na końcu te z komponentami znalezionymi semantycznie / z BOM.
        related_sources = [*semantic["component"]]
        for device_id in device_ids:
            related_sources += symbolic.device_bom_component_ids(device_id)
        instruction_ids = list(
            dict.fromkeys(
                [
                    *symbolic.instructions_using(symbol_components),
                    *semantic["instruction"],
                    *symbolic.instructions_using(
                        [c for c in component_ids if c not in symbol_components] + related_sources
                    ),
                ]
            )
        )[:max_instructions]

        components = await self._base.get_components_by_ids(component_ids) if component_ids else []
        devices = await self._base.get_devices_by_ids(device_ids) if device_ids else []
        instructions = (
            await self._base.get_instructions_by_ids(instruction_ids) if instruction_ids else []
        )
        logger.debug(
            "Hybrydowo: %d symboli, %d trafień wektorowych -> %d/%d/%d rekordów.",
            len(symbol_components) + len(symbol_devices),
            len(hits),
            len(components),
            len(devices),
            len(instructions),
        )
        return HybridSearchResult(
            components=components, devices=devices, instructions=instructions
        )


class IndexedInventoryKnowledgeLookup(IndexedKnowledgeLookup):
    """Jak wyżej, z zapasem użytkownika delegowanym do bazowego lookupu."""

    async def resolve_user_id(self, username: str) -> int | None:
        return await self._base.resolve_user_id(username)

    async def get_user_inventory_summary(
        self, user_id: int, limit: int = 8
    ) -> UserInventorySummary | None:
        return await self._base.get_user_inventory_summary(user_id, limit)


def create_indexed_lookup(base: Any, knowledge_index: KnowledgeIndex) -> IndexedKnowledgeLookup:
    """Adapter z obsługą zapasu tylko wtedy, gdy bazowy lookup ją ma."""
    if isinstance(base, InventoryKnowledgeLookup):
        return IndexedInventoryKnowledgeLookup(base, knowledge_index)
    return IndexedKnowledgeLookup(base, knowledge_index)
