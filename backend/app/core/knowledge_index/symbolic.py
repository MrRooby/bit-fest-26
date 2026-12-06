"""Warstwa A: symboliczny indeks katalogu w RAM (bez AI).

Trzyma tylko klucze symboliczne i relacje, nie treść rekordów:
- `part_number` po normalizacji i jego rdzeń bez sufiksu obudowy -> `component_id`,
- model, producent + model i nazwy handlowe urządzeń -> `device_id`,
- BOM urządzenia (`device_components`) i odwrotny BOM (komponent -> urządzenia),
- komponenty instrukcji (`instruction_components`) i odwrotnie.

Zastępuje `REGEXP_REPLACE(LOWER(part_number), ...)` w SQL. Z tego indeksu korzysta asystent
LLM (numery części, nazwy urządzeń w pytaniu) i moduł VLM (dopasowanie OCR, BOM, odwrotny BOM).
Wszystkie metody są synchroniczne i szybkie; indeks modyfikuje wyłącznie indexer.
"""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Literal

# Wszystko poza literami i cyframi (także `_`) jest separatorem.
_SEPARATOR_RE = re.compile(r"[\W_]+")
_DELIMITED_TOKEN_RE = re.compile(r"[^\W_]+")

# Krótsze klucze dawałyby przypadkowe trafienia (np. "LM" w środku słowa).
MIN_SYMBOL_CHARS = 3
MIN_NAME_MATCH_CHARS = 4

# Zamknięta biała lista sufiksów obudowy, temperatury, opakowania i wersji bezołowiowej.
# Sufiks zdejmujemy tylko wtedy, gdy cała końcówka oznaczenia składa się z tych pozycji,
# więc cyfry rdzenia nigdy nie są obcinane (LM7805 i LM7812 to różne komponenty).
# Pozycje jednoliterowe są dopuszczalne wyłącznie po separatorze (np. `NE555-N`), bo doklejone
# litery często należą do rdzenia (ATmega328P to inny układ niż ATmega328).
PACKAGE_SUFFIXES: frozenset[str] = frozenset(
    {
        # Atmel / Microchip
        "pu", "au", "mu", "mur", "aur", "pur", "an", "ar", "sn", "sl", "ss", "sm",
        # TI / ST / onsemi
        "ct", "dt", "dr", "dr2", "dbr", "dgkr", "dbvr", "pwr", "nsr", "cdr", "cn", "cp", "ce",
        "acz", "bcz",
        # opakowanie i wersje bezołowiowe
        "tr", "rl", "reel", "nopb", "pbf", "g4", "e4", "e3", "rohs", "lf",
        # obudowy
        "dip", "dip8", "dip14", "dip16", "dip28", "pdip", "spdip", "soic", "soic8", "soic14",
        "soic16", "so8", "sop", "sop8", "ssop", "tssop", "msop", "qfn", "dfn", "qfp", "lqfp",
        "tqfp", "bga", "to92", "to126", "to220", "to247", "to263", "sot23", "sot223", "sot89",
        "dpak", "d2pak", "smd", "tht",
    }
)
DELIMITED_ONLY_SUFFIXES: frozenset[str] = frozenset({"n", "p", "d", "t", "g", "x", "a"})

ComponentMatchType = Literal["exact", "package_suffix"]
DeviceMatchType = Literal["manufacturer_model", "model", "trade_name", "contained_name"]


def normalize_symbol(value: str | None) -> str:
    """Ujednolica oznaczenie: małe litery, bez spacji, myślników, kropek i ukośników."""
    if not value:
        return ""
    return _SEPARATOR_RE.sub("", value.casefold())


def _is_suffix_chain(rest: str, *, allow_single_letters: bool) -> bool:
    """Czy `rest` da się w całości złożyć z pozycji białej listy (np. `ctnopb`)."""
    return _suffix_chain_cached(rest, allow_single_letters)


@lru_cache(maxsize=4096)
def _suffix_chain_cached(rest: str, allow_single_letters: bool) -> bool:
    if not rest:
        return True
    allowed = PACKAGE_SUFFIXES | DELIMITED_ONLY_SUFFIXES if allow_single_letters else PACKAGE_SUFFIXES
    for size in range(min(len(rest), 6), 0, -1):
        head = rest[:size]
        if head in allowed and _suffix_chain_cached(rest[size:], allow_single_letters):
            return True
    return False


def base_part_number(value: str | None) -> str:
    """Rdzeń oznaczenia bez sufiksu obudowy podanego po separatorze.

    `ATMEGA328P-PU` -> `atmega328p`, `LM317T/NOPB` -> `lm317t`, `NE555-N` -> `ne555`.
    Sufiks doklejony bez separatora zostaje (rozstrzyga go dopiero porównanie z indeksem).
    """
    if not value:
        return ""
    tokens = _DELIMITED_TOKEN_RE.findall(value.casefold())
    while len(tokens) > 1 and _is_suffix_chain(tokens[-1], allow_single_letters=True):
        tokens.pop()
    return "".join(tokens)


def _strip_glued_suffix(norm: str) -> str:
    """Zdejmuje z oznaczenia rekordu doklejony sufiks z białej listy (`lm7812ct` -> `lm7812`).

    Tylko dla kluczy rekordów w indeksie; rdzeń musi mieć cyfrę i co najmniej 4 znaki.
    Pozycje jednoliterowe nigdy nie są zdejmowane bez separatora.
    """
    for cut in range(len(norm) - 1, MIN_SYMBOL_CHARS, -1):
        head, rest = norm[:cut], norm[cut:]
        if any(ch.isdigit() for ch in head) and _is_suffix_chain(rest, allow_single_letters=False):
            return head
    return norm


def _same_manufacturer(a: str, b: str) -> bool:
    """Zgodność producentów po normalizacji: równe albo dłuższa nazwa zawiera krótszą
    (min. 4 znaki, żeby "ST" nie pasowało do "Texas Instruments")."""
    if not a or not b:
        return False
    if a == b:
        return True
    shorter, longer = sorted((a, b), key=len)
    return len(shorter) >= MIN_NAME_MATCH_CHARS and shorter in longer


# --- Rekordy indeksu ---------------------------------------------------------------------


@dataclass(slots=True)
class ComponentEntry:
    id: int
    part_number: str
    norm: str
    base: str
    manufacturer_norm: str
    source: str
    trust_points: int


_OCR_FUZZY_TABLE = str.maketrans({"o": "0", "i": "1", "l": "1"})


def _damerau_le_1(a: str, b: str) -> bool:
    """Sprawdza odległość Damerau-Levenshteina ≤ 1 dla ciągów o długości ≥ 4."""
    if len(a) < 4 or len(b) < 4 or a == b or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        diffs = [i for i, (ca, cb) in enumerate(zip(a, b)) if ca != cb]
        if len(diffs) == 1:
            return True
        if len(diffs) == 2:
            i, j = diffs
            return j == i + 1 and a[i] == b[j] and a[j] == b[i]
        return False
    shorter, longer = (a, b) if len(a) < len(b) else (b, a)
    i = j = 0
    skipped = False
    while i < len(shorter) and j < len(longer):
        if shorter[i] == longer[j]:
            i += 1
            j += 1
        elif skipped:
            return False
        else:
            skipped = True
            j += 1
    return True


@dataclass(slots=True)
class DeviceEntry:
    id: int
    manufacturer: str
    model: str
    trust_points: int
    category: str | None = None
    trade_names: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class ComponentMatch:
    """Wynik dopasowania oznaczenia do katalogu."""

    component_id: int
    match_type: ComponentMatchType
    matched_text: str
    in_device_bom: bool = False
    candidate_ids: tuple[int, ...] = ()

    @property
    def is_ambiguous(self) -> bool:
        return len(self.candidate_ids) > 1


@dataclass(frozen=True, slots=True)
class DeviceMatch:
    device_id: int
    match_type: DeviceMatchType
    candidate_ids: tuple[int, ...] = ()


@dataclass(frozen=True, slots=True)
class BomEntry:
    component_id: int
    quantity: int


@dataclass(frozen=True, slots=True)
class DeviceOverlap:
    device_id: int
    overlap: int
    bom_size: int
    matched_component_ids: tuple[int, ...] = ()


@dataclass(slots=True)
class SymbolicStats:
    components: int = 0
    devices: int = 0
    instructions: int = 0
    bom_links: int = 0
    instruction_links: int = 0


@dataclass(slots=True)
class _KeyIndex:
    """Klucz znormalizowany -> zbiór ID (z obsługą usuwania)."""

    data: dict[str, set[int]] = field(default_factory=lambda: defaultdict(set))

    def add(self, key: str, item_id: int) -> None:
        if key:
            self.data[key].add(item_id)

    def discard(self, key: str, item_id: int) -> None:
        ids = self.data.get(key)
        if ids is None:
            return
        ids.discard(item_id)
        if not ids:
            del self.data[key]

    def get(self, key: str) -> set[int]:
        return self.data.get(key, set())


class SymbolicCatalogIndex:
    """Warstwa A. Ładowana z MariaDB przez indexer, odczytywana przez LLM i VLM."""

    def __init__(self) -> None:
        self._components: dict[int, ComponentEntry] = {}
        self._by_norm = _KeyIndex()
        self._by_base = _KeyIndex()
        self._devices: dict[int, DeviceEntry] = {}
        self._device_keys: dict[str, _KeyIndex] = {
            "manufacturer_model": _KeyIndex(),
            "model": _KeyIndex(),
            "trade_name": _KeyIndex(),
        }
        self._device_manufacturer_norm: dict[int, str] = {}
        self._bom: dict[int, dict[int, int]] = {}
        self._reverse_bom: dict[int, set[int]] = defaultdict(set)
        self._instructions: set[int] = set()
        self._instruction_components: dict[int, set[int]] = {}
        self._reverse_instructions: dict[int, set[int]] = defaultdict(set)

    # --- Modyfikacje (tylko indexer) --------------------------------------------------

    def upsert_component(
        self,
        component_id: int,
        part_number: str,
        *,
        manufacturer: str | None = None,
        source: str | None = None,
        trust_points: int = 0,
    ) -> None:
        self.remove_component(component_id)
        entry = ComponentEntry(
            id=component_id,
            part_number=part_number,
            norm=normalize_symbol(part_number),
            base=_strip_glued_suffix(base_part_number(part_number)),
            manufacturer_norm=normalize_symbol(manufacturer),
            source=(source or "").strip().casefold(),
            trust_points=max(0, int(trust_points or 0)),
        )
        self._components[component_id] = entry
        self._by_norm.add(entry.norm, component_id)
        self._by_base.add(entry.base, component_id)

    def remove_component(self, component_id: int) -> None:
        """Usuwa komponent z kluczy symboli. Relacje BOM/instrukcji zostają (zarządzają nimi
        tabele relacji), a odczyty pomijają komponenty spoza indeksu."""
        entry = self._components.pop(component_id, None)
        if entry is not None:
            self._by_norm.discard(entry.norm, component_id)
            self._by_base.discard(entry.base, component_id)

    def upsert_device(
        self,
        device_id: int,
        manufacturer: str,
        model: str,
        *,
        category: str | None = None,
        trust_points: int = 0,
    ) -> None:
        old = self._devices.get(device_id)
        trade_names = old.trade_names if old else ()
        self._drop_device_keys(device_id)
        self._devices[device_id] = DeviceEntry(
            id=device_id,
            manufacturer=manufacturer,
            model=model,
            trust_points=max(0, int(trust_points or 0)),
            category=(category.strip() if category and category.strip() else None),
            trade_names=trade_names,
        )
        self._add_device_keys(device_id)

    def set_device_trade_names(self, device_id: int, trade_names: Iterable[str]) -> None:
        entry = self._devices.get(device_id)
        if entry is None:
            return
        self._drop_device_keys(device_id)
        entry.trade_names = tuple(dict.fromkeys(t for t in trade_names if t and t.strip()))
        self._add_device_keys(device_id)

    def remove_device(self, device_id: int) -> None:
        self._drop_device_keys(device_id)
        self._devices.pop(device_id, None)
        self.set_device_bom(device_id, {})
        self._bom.pop(device_id, None)

    def set_device_bom(self, device_id: int, components: Mapping[int, int]) -> None:
        """Zastępuje cały BOM urządzenia (component_id -> ilość)."""
        for component_id in self._bom.get(device_id, {}):
            devices = self._reverse_bom.get(component_id)
            if devices is not None:
                devices.discard(device_id)
                if not devices:
                    del self._reverse_bom[component_id]
        if device_id not in self._devices:
            self._bom.pop(device_id, None)
            return
        self._bom[device_id] = {int(cid): max(1, int(qty or 1)) for cid, qty in components.items()}
        for component_id in self._bom[device_id]:
            self._reverse_bom[component_id].add(device_id)

    def upsert_instruction(self, instruction_id: int) -> None:
        self._instructions.add(instruction_id)

    def remove_instruction(self, instruction_id: int) -> None:
        self.set_instruction_components(instruction_id, ())
        self._instructions.discard(instruction_id)
        self._instruction_components.pop(instruction_id, None)

    def set_instruction_components(self, instruction_id: int, component_ids: Iterable[int]) -> None:
        for component_id in self._instruction_components.get(instruction_id, set()):
            instructions = self._reverse_instructions.get(component_id)
            if instructions is not None:
                instructions.discard(instruction_id)
                if not instructions:
                    del self._reverse_instructions[component_id]
        if instruction_id not in self._instructions:
            self._instruction_components.pop(instruction_id, None)
            return
        ids = {int(cid) for cid in component_ids}
        self._instruction_components[instruction_id] = ids
        for component_id in ids:
            self._reverse_instructions[component_id].add(instruction_id)

    def _device_key_values(self, entry: DeviceEntry) -> dict[str, list[str]]:
        return {
            "manufacturer_model": [normalize_symbol(f"{entry.manufacturer}{entry.model}")],
            "model": [normalize_symbol(entry.model)],
            "trade_name": [normalize_symbol(t) for t in entry.trade_names],
        }

    def _add_device_keys(self, device_id: int) -> None:
        entry = self._devices[device_id]
        for kind, keys in self._device_key_values(entry).items():
            for key in keys:
                self._device_keys[kind].add(key, device_id)
        self._device_manufacturer_norm[device_id] = normalize_symbol(entry.manufacturer)

    def _drop_device_keys(self, device_id: int) -> None:
        entry = self._devices.get(device_id)
        if entry is None:
            return
        for kind, keys in self._device_key_values(entry).items():
            for key in keys:
                self._device_keys[kind].discard(key, device_id)
        self._device_manufacturer_norm.pop(device_id, None)

    # --- Odczyt: stan i relacje -------------------------------------------------------

    def stats(self) -> SymbolicStats:
        return SymbolicStats(
            components=len(self._components),
            devices=len(self._devices),
            instructions=len(self._instructions),
            bom_links=sum(len(b) for b in self._bom.values()),
            instruction_links=sum(len(c) for c in self._instruction_components.values()),
        )

    def component_ids(self) -> list[int]:
        return sorted(self._components)

    def device_ids(self) -> list[int]:
        return sorted(self._devices)

    def instruction_ids(self) -> list[int]:
        return sorted(self._instructions)

    def has_component(self, component_id: int) -> bool:
        return component_id in self._components

    def has_device(self, device_id: int) -> bool:
        return device_id in self._devices

    def has_instruction(self, instruction_id: int) -> bool:
        return instruction_id in self._instructions

    def component_is_linked(self, component_id: int) -> bool:
        """Komponent występuje w BOM-ie aktywnego urządzenia albo w aktywnej instrukcji."""
        return bool(
            self._reverse_bom.get(component_id) or self._reverse_instructions.get(component_id)
        )

    def device_bom_component_ids(self, device_id: int) -> list[int]:
        return [e.component_id for e in self.get_device_bom(device_id)]

    def is_linked(self, item_type: str, item_id: int) -> bool:
        """Czy rekord jest powiązany relacją BOM/instrukcji (premia w rankingu Warstwy B)."""
        if item_type == "component":
            return self.component_is_linked(item_id)
        if item_type == "device":
            return bool(self._bom.get(item_id))
        if item_type == "instruction":
            return bool(self._instruction_components.get(item_id))
        return False

    def devices_containing(self, component_id: int) -> list[int]:
        return sorted(self._reverse_bom.get(component_id, ()))

    def instructions_using(self, component_ids: Iterable[int]) -> list[int]:
        """Instrukcje wymagające któregoś z komponentów (najwięcej wspólnych pierwsze)."""
        counts: dict[int, int] = defaultdict(int)
        for component_id in set(component_ids):
            if component_id not in self._components:
                continue
            for instruction_id in self._reverse_instructions.get(component_id, ()):
                counts[instruction_id] += 1
        return sorted(counts, key=lambda iid: (-counts[iid], iid))

    def instruction_components(self, instruction_id: int) -> list[int]:
        return sorted(self._instruction_components.get(instruction_id, ()))

    # --- Ranking ----------------------------------------------------------------------

    def _component_rank_key(self, component_id: int) -> tuple[int, int, int, int]:
        """Remis przy `trust_points = 0`: zaufanie, powiązanie z BOM/instrukcją, `manual`, id."""
        entry = self._components[component_id]
        return (
            -entry.trust_points,
            0 if self.component_is_linked(component_id) else 1,
            0 if entry.source == "manual" else 1,
            component_id,
        )

    def rank_components(self, component_ids: Iterable[int]) -> list[int]:
        return sorted(
            (cid for cid in set(component_ids) if cid in self._components),
            key=self._component_rank_key,
        )

    def _device_rank_key(self, device_id: int) -> tuple[int, int, int]:
        entry = self._devices[device_id]
        return (-entry.trust_points, 0 if self._bom.get(device_id) else 1, device_id)

    # --- Odczyt: dopasowania symboli (asystent) ---------------------------------------

    def _candidates_for_symbol(self, text: str) -> tuple[ComponentMatchType, set[int]] | None:
        norm = normalize_symbol(text)
        if len(norm) < MIN_SYMBOL_CHARS:
            return None
        if exact := self._by_norm.get(norm):
            return "exact", set(exact)

        candidates: set[int] = set()
        base = base_part_number(text)
        if len(base) >= MIN_SYMBOL_CHARS:
            # Zapytanie z sufiksem po separatorze (ATMEGA328P-PU) albo rekord z sufiksem.
            candidates |= self._by_norm.get(base)
            candidates |= self._by_base.get(base)
        candidates |= self._by_base.get(norm)
        if not candidates:
            # Sufiks doklejony bez separatora (LM7805CT): rdzeń musi istnieć w indeksie,
            # a cała reszta musi być złożona z białej listy.
            for cut in range(len(norm) - 1, MIN_SYMBOL_CHARS, -1):
                head, rest = norm[:cut], norm[cut:]
                if not _is_suffix_chain(rest, allow_single_letters=False):
                    continue
                found = self._by_norm.get(head) | self._by_base.get(head)
                if found:
                    candidates |= found
                    break
        if candidates:
            return "package_suffix", candidates
        return None

    def find_components_by_symbols(self, symbols: Sequence[str], limit: int) -> list[int]:
        """ID komponentów dla numerów części z pytania: dokładne trafienia pierwsze."""
        exact: list[int] = []
        suffix: list[int] = []
        for symbol in symbols:
            found = self._candidates_for_symbol(symbol)
            if found is None:
                continue
            match_type, ids = found
            (exact if match_type == "exact" else suffix).extend(self.rank_components(ids))
        ordered = list(dict.fromkeys([*exact, *suffix]))
        return ordered[: max(0, limit)]

    def find_devices_in_text(self, text: str, terms: Sequence[str] = (), limit: int = 3) -> list[int]:
        """Urządzenia, których model / producent+model / nazwa handlowa występuje w tekście,
        albo zawierające któryś z terminów. Dłuższe dopasowanie nazwy pierwsze."""
        haystack = normalize_symbol(text)
        term_keys = [k for t in terms if len(k := normalize_symbol(t)) >= MIN_SYMBOL_CHARS]
        scored: dict[int, int] = {}
        for kind_index in self._device_keys.values():
            for key, ids in kind_index.data.items():
                hit = 0
                if len(key) >= MIN_NAME_MATCH_CHARS and key in haystack:
                    hit = len(key)
                elif any(k in key for k in term_keys):
                    hit = 1
                if hit:
                    for device_id in ids:
                        scored[device_id] = max(scored.get(device_id, 0), hit)
        ordered = sorted(scored, key=lambda did: (-scored[did], *self._device_rank_key(did)))
        return ordered[: max(0, limit)]

    # --- Publiczne API dla adaptera VLM -----------------------------------------------

    def find_component_match(
        self,
        part_number: str | None,
        ocr_marking: str | None = None,
        manufacturer: str | None = None,
        device_id: int | None = None,
    ) -> ComponentMatch | None:
        """Dopasowuje oznaczenie z VLM do istniejącego komponentu (bez podobieństwa wektorów).

        Kolejność prób: `part_number`, potem napis z obudowy (`ocr_marking`: całość, linie,
        pojedyncze tokeny i pary sąsiednich tokenów). W obrębie jednej próby: dokładne
        dopasowanie przed sufiksem obudowy. Kandydaci są sortowani: obecność w BOM-ie
        `device_id`, zgodność producenta, `trust_points`, powiązanie z BOM/instrukcją,
        `source='manual'`, `id`. Brak dopasowania = `None` (nigdy "najbliższa" część).
        """
        attempts: list[str] = []
        if part_number:
            attempts.append(part_number)
        if ocr_marking:
            attempts.append(ocr_marking)
            lines = [ln for ln in re.split(r"[\r\n]+", ocr_marking) if ln.strip()]
            attempts.extend(lines)
            for line in lines:
                tokens = line.split()
                attempts.extend(tokens)
                attempts.extend(f"{a} {b}" for a, b in zip(tokens, tokens[1:]))

        manufacturer_norm = normalize_symbol(manufacturer)
        bom = self._bom.get(device_id, {}) if device_id is not None else {}

        for text in dict.fromkeys(a.strip() for a in attempts if a and a.strip()):
            found = self._candidates_for_symbol(text)
            if found is None:
                continue
            match_type, ids = found

            def key(cid: int) -> tuple[int, int, tuple[int, int, int, int]]:
                entry = self._components[cid]
                manufacturer_ok = _same_manufacturer(manufacturer_norm, entry.manufacturer_norm)
                return (
                    0 if cid in bom else 1,
                    0 if manufacturer_ok else 1,
                    self._component_rank_key(cid),
                )

            ordered = sorted((cid for cid in ids if cid in self._components), key=key)
            if not ordered:
                continue
            return ComponentMatch(
                component_id=ordered[0],
                match_type=match_type,
                matched_text=text,
                in_device_bom=ordered[0] in bom,
                candidate_ids=tuple(ordered),
            )
        return None

    def find_device_match(
        self, manufacturer: str | None = None, model: str | None = None
    ) -> DeviceMatch | None:
        """Dopasowuje urządzenie po producencie i modelu (także nazwach handlowych).

        Kolejność: producent+model, sam model, nazwa handlowa, a na końcu najdłuższa znana
        nazwa (min. 4 znaki) zawarta w podanym modelu (np. "PinePhone Pro Explorer").
        Gdy podano producenta, urządzenia innego producenta są odrzucane.
        """
        model_norm = normalize_symbol(model)
        manufacturer_norm = normalize_symbol(manufacturer)
        if not model_norm:
            return None

        def manufacturer_ok(device_id: int) -> bool:
            if not manufacturer_norm:
                return True
            return _same_manufacturer(
                manufacturer_norm, self._device_manufacturer_norm.get(device_id, "")
            )

        lookups: list[tuple[DeviceMatchType, str, str]] = [
            ("manufacturer_model", "manufacturer_model", manufacturer_norm + model_norm),
            ("manufacturer_model", "manufacturer_model", model_norm),
            ("model", "model", model_norm),
            ("trade_name", "trade_name", model_norm),
        ]
        for match_type, kind, key in lookups:
            ids = [d for d in self._device_keys[kind].get(key) if manufacturer_ok(d)]
            if ids:
                ordered = sorted(ids, key=self._device_rank_key)
                return DeviceMatch(ordered[0], match_type, tuple(ordered))

        best_len = 0
        best: set[int] = set()
        for kind in ("model", "trade_name", "manufacturer_model"):
            for key, ids in self._device_keys[kind].data.items():
                if len(key) < MIN_NAME_MATCH_CHARS or key not in model_norm:
                    continue
                valid = {d for d in ids if manufacturer_ok(d)}
                if not valid:
                    continue
                if len(key) > best_len:
                    best_len, best = len(key), set(valid)
                elif len(key) == best_len:
                    best |= valid
        if best:
            ordered = sorted(best, key=self._device_rank_key)
            return DeviceMatch(ordered[0], "contained_name", tuple(ordered))

        if (manufacturer_norm and len(model_norm) >= 3) or len(model_norm) >= 4:
            best_prefix_len: int | None = None
            best_prefix: set[int] = set()
            for kind in ("model", "trade_name"):
                for key, ids in self._device_keys[kind].data.items():
                    if not key.startswith(model_norm):
                        continue
                    valid = {d for d in ids if manufacturer_ok(d)}
                    if not valid:
                        continue
                    if best_prefix_len is None or len(key) < best_prefix_len:
                        best_prefix_len, best_prefix = len(key), set(valid)
                    elif len(key) == best_prefix_len:
                        best_prefix |= valid
            if best_prefix:
                ordered = sorted(best_prefix, key=self._device_rank_key)
                return DeviceMatch(ordered[0], "contained_name", tuple(ordered))

        return None

    def get_device_bom(self, device_id: int) -> list[BomEntry]:
        """BOM urządzenia (pusta lista dla nieznanego urządzenia)."""
        bom = self._bom.get(device_id, {})
        present = [(cid, qty) for cid, qty in bom.items() if cid in self._components]
        present.sort(key=lambda kv: self._component_rank_key(kv[0]))
        return [BomEntry(component_id=cid, quantity=qty) for cid, qty in present]

    def find_devices_by_components(
        self, component_ids: Iterable[int], min_overlap: int = 2
    ) -> list[DeviceOverlap]:
        """Odwrotny BOM: urządzenia zawierające co najmniej `min_overlap` z podanych komponentów.

        Sortowanie: liczba wspólnych komponentów, pokrycie BOM-u, `trust_points`, id.
        """
        wanted = {cid for cid in component_ids if cid in self._components}
        matched: dict[int, set[int]] = defaultdict(set)
        for component_id in wanted:
            for device_id in self._reverse_bom.get(component_id, ()):
                matched[device_id].add(component_id)
        result = [
            DeviceOverlap(
                device_id=device_id,
                overlap=len(cids),
                bom_size=len(self._bom.get(device_id, {})),
                matched_component_ids=tuple(sorted(cids)),
            )
            for device_id, cids in matched.items()
            if len(cids) >= max(1, min_overlap) and device_id in self._devices
        ]
        result.sort(
            key=lambda o: (
                -o.overlap,
                -(o.overlap / o.bom_size if o.bom_size else 0.0),
                *self._device_rank_key(o.device_id),
            )
        )
        return result

    def find_component_candidates(self, query: str, limit: int = 3) -> list[int]:
        """Zwraca ID kandydatów komponentów (OCR O<->0/I<->1, prefiks >=5 lub Damerau <=1)."""
        norm = normalize_symbol(query)
        if len(norm) < 4:
            return []
        fuzzy_q = norm.translate(_OCR_FUZZY_TABLE)

        scored: dict[int, tuple[int, tuple[int, int, int, int]]] = {}
        for key, ids in self._by_norm.data.items():
            if key == norm:
                continue
            if key.translate(_OCR_FUZZY_TABLE) == fuzzy_q:
                prio = 0
            elif len(norm) >= 5 and (
                key.startswith(norm) or (len(key) >= 5 and norm.startswith(key))
            ):
                prio = 1
            elif abs(len(key) - len(norm)) <= 1 and _damerau_le_1(norm, key):
                prio = 2
            else:
                continue
            for cid in ids:
                if cid not in self._components:
                    continue
                rank = (prio, self._component_rank_key(cid))
                prev = scored.get(cid)
                if prev is None or rank < prev:
                    scored[cid] = rank

        ordered = sorted(scored.items(), key=lambda item: item[1])
        return [cid for cid, _ in ordered[: max(0, limit)]]

    def find_category_components(
        self, category: str, limit: int = 5
    ) -> list[tuple[int, int]]:
        """Zwraca najczęstsze `(component_id, device_count)` z BOM-ów danej kategorii urządzeń."""
        target = category.strip().casefold()
        if not target:
            return []

        counts: dict[int, int] = defaultdict(int)
        for dev_id, dev in self._devices.items():
            if not dev.category or dev.category.strip().casefold() != target:
                continue
            for cid in self._bom.get(dev_id, {}):
                if cid in self._components:
                    counts[cid] += 1

        ordered = sorted(
            counts.items(),
            key=lambda kv: (-kv[1], self._component_rank_key(kv[0])),
        )
        return ordered[: max(0, limit)]
