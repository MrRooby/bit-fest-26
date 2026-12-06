"""Protokół odczytu katalogu komponentów/urządzeń (DB.md) oraz implementacja testowa."""

import re
from collections.abc import Mapping, Sequence
from typing import Protocol

from pydantic import BaseModel, Field

_PART_SEPARATORS_RE = re.compile(r"[\s\-_./]+")
_PARENS_RE = re.compile(r"\([^)]*\)")
_DEVICE_NOISE_WORDS = frozenset(
    {
        "foundation",
        "electronics",
        "inc",
        "corp",
        "corporation",
        "co",
        "ltd",
        "gmbh",
        "llc",
        "technologies",
        "technology",
    }
)

# Zamknięta biała lista sufiksów obudowy/pakowania — nigdy nie zmienia cyfr w rdzeniu.
_HYPHEN_PACKAGE_SUFFIXES = (
    "-16AU",
    "-SOIC",
    "-DIP",
    "-SMD",
    "-THT",
    "-DGK",
    "-T3G",
    "-PU",
    "-AU",
    "-MU",
    "-DR",
    "-TR",
    "-N",
    "-D",
)
_BARE_MULTI_PACKAGE_SUFFIXES = (
    "SOIC",
    "DIP",
    "SMD",
    "THT",
    "DGK",
    "T3G",
    "PU",
    "AU",
    "MU",
    "DR",
    "TR",
)
_BARE_SINGLE_PACKAGE_SUFFIXES = ("N", "D")
_OCR_TRANS_TABLE = str.maketrans({"o": "0", "i": "1", "l": "1"})


def _norm(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned.casefold() if cleaned else None


def normalize_part_number(value: str | None) -> str:
    """Usuwa separatory (spacje, myślniki, kropki, ukośniki, podkreślenia) i sprowadza do casefold."""
    if not value:
        return ""
    return _PART_SEPARATORS_RE.sub("", value.strip()).casefold()


def strip_package_suffix(part_number: str) -> str:
    """Ucina wyłącznie sufiksy z zamkniętej białej listy obudów i zwraca znormalizowany rdzeń."""
    raw = part_number.strip().upper()
    if not raw:
        return ""

    for suffix in _HYPHEN_PACKAGE_SUFFIXES:
        if raw.endswith(suffix):
            core = raw[: -len(suffix)]
            if len(normalize_part_number(core)) >= 4 and any(ch.isdigit() for ch in core):
                return normalize_part_number(core)

    for suffix in _BARE_MULTI_PACKAGE_SUFFIXES:
        if raw.endswith(suffix):
            core = raw[: -len(suffix)]
            if len(normalize_part_number(core)) >= 4 and any(ch.isdigit() for ch in core):
                return normalize_part_number(core)

    for suffix in _BARE_SINGLE_PACKAGE_SUFFIXES:
        if raw.endswith(suffix) and len(raw) >= 5 and raw[-2].isdigit():
            core = raw[:-1]
            if len(normalize_part_number(core)) >= 4:
                return normalize_part_number(core)

    return normalize_part_number(raw)


def ocr_fuzzy_key(norm: str) -> str:
    """Zamienia częste pomyłki OCR (O->0, I/L->1) wyłącznie dla dopasowań typu `candidate`."""
    return norm.casefold().translate(_OCR_TRANS_TABLE)


def levenshtein_le_1(a: str, b: str) -> bool:
    """Sprawdza czy odległość edycyjna wynosi ≤ 1 (lub 1 zamiana sąsiednich znaków) dla ciągów ≥ 4."""
    if len(a) < 4 or len(b) < 4:
        return False
    if a == b:
        return True
    if abs(len(a) - len(b)) > 1:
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


def normalize_device_text(value: str | None) -> str:
    """Czyści nazwę producenta lub modelu urządzenia (usuwa nawiasy i słowa szumowe)."""
    if not value:
        return ""
    without_parens = _PARENS_RE.sub(" ", value)
    tokens = [
        tok
        for tok in re.split(r"[\s,]+", without_parens.strip().casefold())
        if tok and tok not in _DEVICE_NOISE_WORDS
    ]
    return " ".join(tokens)


class KnownDeviceComponent(BaseModel):
    """Komponent powiązany z dopasowanym urządzeniem przez `device_components`."""

    component_id: int
    part_number: str
    name: str
    manufacturer: str | None = None
    category: str | None = None
    quantity: int = Field(default=1, ge=1)
    trust_points: int = Field(default=0, ge=0)


class ComponentMatch(BaseModel):
    """Najlepsze dopasowanie komponentu z tabeli `components`."""

    id: int
    part_number: str
    name: str
    manufacturer: str | None = None
    category: str | None = None
    manufacturer_doc_url: str | None = None
    alldatasheet_url: str | None = None
    trust_points: int = Field(default=0, ge=0)


class DeviceMatch(BaseModel):
    """Dopasowane urządzenie z tabeli `devices` wraz z listą `device_components`."""

    id: int
    manufacturer: str
    model: str
    category: str | None = None
    manufacturer_doc_url: str | None = None
    trust_points: int = Field(default=0, ge=0)
    known_components: list[KnownDeviceComponent] = Field(default_factory=list)


class CatalogLookup(Protocol):
    """Interfejs tylko-do-odczytu dopasowujący wyniki VLM do rekordów z MariaDB."""

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        """Wyszukuje pojedynczy najlepszy rekord komponentu po oznaczeniu katalogowym."""
        ...

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        """Wyszukuje urządzenie po `(manufacturer, model)` lub po `device_trade_names`."""
        ...


class NullCatalogLookup:
    """Pusta implementacja katalogu (zawsze zwraca brak dopasowań)."""

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        return None

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        return None


def _rank_key(item: ComponentMatch | DeviceMatch) -> tuple[int, int]:
    # Sortowanie malejące wg trust_points, przy remisie niższe id.
    return (item.trust_points, -item.id)


def _pick_best_component(
    matches: Sequence[ComponentMatch], manufacturer: str | None
) -> ComponentMatch:
    target_manufacturer = _norm(manufacturer)
    if target_manufacturer:
        manufacturer_matches = [
            comp for comp in matches if _norm(comp.manufacturer) == target_manufacturer
        ]
        if manufacturer_matches:
            return max(manufacturer_matches, key=_rank_key)
    return max(matches, key=_rank_key)


class InMemoryCatalogLookup:
    """Testowa implementacja `CatalogLookup` działająca na danych w pamięci."""

    def __init__(
        self,
        *,
        components: Sequence[ComponentMatch] = (),
        devices: Sequence[DeviceMatch] = (),
        trade_names: Mapping[str, int] | None = None,
    ) -> None:
        self._components = list(components)
        self._devices = list(devices)
        self._devices_by_id = {device.id: device for device in self._devices}
        self._trade_names: dict[str, int] = {}
        self._norm_trade_names: dict[str, int] = {}
        if trade_names:
            for name, device_id in trade_names.items():
                key = _norm(name)
                if key:
                    self._trade_names[key] = device_id
                norm_key = normalize_device_text(name)
                if norm_key:
                    self._norm_trade_names[norm_key] = device_id

    async def find_component(
        self, part_number: str, manufacturer: str | None = None
    ) -> ComponentMatch | None:
        target_part = _norm(part_number)
        if not target_part:
            return None

        exact_matches = [
            comp for comp in self._components if _norm(comp.part_number) == target_part
        ]
        if exact_matches:
            return _pick_best_component(exact_matches, manufacturer)

        target_norm = normalize_part_number(part_number)
        if target_norm:
            norm_matches = [
                comp
                for comp in self._components
                if normalize_part_number(comp.part_number) == target_norm
            ]
            if norm_matches:
                return _pick_best_component(norm_matches, manufacturer)

        target_base = strip_package_suffix(part_number)
        if target_base:
            suffix_matches = [
                comp
                for comp in self._components
                if strip_package_suffix(comp.part_number) == target_base
            ]
            if suffix_matches:
                return _pick_best_component(suffix_matches, manufacturer)

        return None

    async def find_component_candidates(
        self, query: str, limit: int = 3
    ) -> list[ComponentMatch]:
        """Zwraca przybliżonych kandydatów komponentów (OCR fuzzy, prefiks, Levenshtein ≤ 1)."""
        norm_query = normalize_part_number(query)
        if len(norm_query) < 4:
            return []

        fuzzy_query = ocr_fuzzy_key(norm_query)
        base_query = strip_package_suffix(query)
        fuzzy_base = ocr_fuzzy_key(base_query) if base_query else ""

        scored: list[tuple[int, int, int, ComponentMatch]] = []
        for comp in self._components:
            comp_norm = normalize_part_number(comp.part_number)
            comp_base = strip_package_suffix(comp.part_number)
            if not comp_norm:
                continue

            if ocr_fuzzy_key(comp_norm) == fuzzy_query or (
                fuzzy_base and ocr_fuzzy_key(comp_base) == fuzzy_base
            ):
                priority = 0
            elif comp_norm.startswith(norm_query) or norm_query.startswith(comp_norm):
                priority = 1
            elif levenshtein_le_1(norm_query, comp_norm):
                priority = 2
            else:
                continue

            scored.append((priority, -comp.trust_points, comp.id, comp))

        scored.sort(key=lambda item: (item[0], item[1], item[2]))
        return [item[3] for item in scored[:limit]]

    async def find_device(
        self, manufacturer: str | None, model: str | None
    ) -> DeviceMatch | None:
        norm_manufacturer = _norm(manufacturer)
        norm_model = _norm(model)

        if norm_manufacturer and norm_model:
            direct = [
                dev
                for dev in self._devices
                if _norm(dev.manufacturer) == norm_manufacturer
                and _norm(dev.model) == norm_model
            ]
            if direct:
                return max(direct, key=_rank_key)

        candidates: list[str] = []
        if norm_model:
            candidates.append(norm_model)
        if norm_manufacturer and norm_model:
            candidates.append(f"{norm_manufacturer} {norm_model}")

        for key in candidates:
            device_id = self._trade_names.get(key)
            if device_id is not None and device_id in self._devices_by_id:
                return self._devices_by_id[device_id]

        # Dopasowanie znormalizowane i prefiksowe bez rewizji (np. "Uno" -> "UNO R3").
        q_mfg = normalize_device_text(manufacturer)
        q_mod = normalize_device_text(model)
        if not q_mod:
            return None

        for norm_key in (q_mod, f"{q_mfg} {q_mod}".strip()):
            device_id = self._norm_trade_names.get(norm_key)
            if device_id is not None and device_id in self._devices_by_id:
                return self._devices_by_id[device_id]

        q_mod_eff = q_mod
        if q_mfg and q_mod.startswith(f"{q_mfg} "):
            q_mod_eff = q_mod[len(q_mfg) + 1 :].strip()
        full_q = f"{q_mfg} {q_mod_eff}".strip()

        fuzzy_devices: list[DeviceMatch] = []
        for dev in self._devices:
            d_mfg = normalize_device_text(dev.manufacturer)
            d_mod = normalize_device_text(dev.model)
            if q_mfg and not (d_mfg == q_mfg or d_mfg in q_mfg or q_mfg in d_mfg):
                continue

            full_d = f"{d_mfg} {d_mod}".strip()
            if d_mod == q_mod_eff or (
                len(q_mod_eff) >= 3
                and (
                    d_mod.startswith(f"{q_mod_eff} ")
                    or q_mod_eff.startswith(f"{d_mod} ")
                )
            ) or (
                len(full_q) >= 4
                and (
                    full_d == full_q
                    or full_d.startswith(f"{full_q} ")
                    or full_q.startswith(f"{full_d} ")
                )
            ):
                fuzzy_devices.append(dev)

        if fuzzy_devices:
            return max(fuzzy_devices, key=_rank_key)

        return None

    async def find_devices_by_components(
        self, component_ids: Sequence[int], min_overlap: int = 2
    ) -> list[DeviceMatch]:
        """Reverse BOM: zwraca urządzenia zawierające co najmniej `min_overlap` wykrytych układów."""
        target_ids = set(component_ids)
        if len(target_ids) < min_overlap:
            return []

        matches: list[tuple[int, int, int, DeviceMatch]] = []
        for dev in self._devices:
            dev_comp_ids = {kc.component_id for kc in dev.known_components}
            overlap = len(target_ids & dev_comp_ids)
            if overlap >= min_overlap:
                matches.append((-overlap, -dev.trust_points, dev.id, dev))

        matches.sort(key=lambda item: (item[0], item[1], item[2]))
        return [item[3] for item in matches]

    async def find_category_components(
        self, category: str, limit: int = 5
    ) -> list[KnownDeviceComponent]:
        """Zwraca najczęstsze komponenty w danej kategorii urządzeń na bazie BOM-ów."""
        target = category.strip().casefold()
        if not target:
            return []

        counts: dict[int, int] = {}
        samples: dict[int, KnownDeviceComponent] = {}
        for dev in self._devices:
            if not dev.category or dev.category.strip().casefold() != target:
                continue
            for kc in dev.known_components:
                counts[kc.component_id] = counts.get(kc.component_id, 0) + 1
                samples.setdefault(kc.component_id, kc)

        ordered = sorted(
            samples.values(),
            key=lambda kc: (-counts[kc.component_id], -kc.trust_points, kc.component_id),
        )
        return ordered[: max(0, limit)]
