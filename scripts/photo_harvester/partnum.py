"""Normalizacja numerów części i generowanie zapytań."""
from __future__ import annotations

import re

_FAMILY_RE = re.compile(r"^([A-Za-z]+\d+(?:[A-Za-z]{1,2}\d{2,4})?)")


def normalize(part_number: str) -> str:
    """Zwraca postać porównywalną: małe litery, same znaki alfanumeryczne."""
    return re.sub(r"[^a-z0-9]", "", (part_number or "").lower())


def family(part_number: str) -> str | None:
    """Rodzina układu bez sufiksu obudowy/pakowania, albo None gdy brak różnicy.

    GD32VF103TBU6 -> GD32VF103, STM32F103C8T6 -> STM32F103, ATmega328P -> ATmega328.
    """
    pn = (part_number or "").strip()
    base = re.split(r"[-/ ,]", pn, maxsplit=1)[0]
    m = _FAMILY_RE.match(base)
    fam = m.group(1) if m else base
    # rodzina musi być wystarczająco specyficzna (np. LIS3 z LIS3MDL — nie)
    if len(fam) < 4 or sum(ch.isdigit() for ch in fam) < 3 or normalize(fam) == normalize(pn):
        return None
    return fam


def build_queries(part_number: str, name: str = "", manufacturer: str = "",
                  item_type: str = "component") -> list[str]:
    """Uporządkowane zapytania: dokładny numer, rodzina, producent + model."""
    pn = (part_number or "").strip()
    out: list[str] = []
    if pn:
        out.append(f'"{pn}"')
    fam = family(pn)
    if fam:
        out.append(f'"{fam}"')
    if manufacturer and pn:
        out.append(f"{manufacturer} {fam or pn}")
    seen, res = set(), []
    for q in out:
        if q not in seen:
            seen.add(q)
            res.append(q)
    return res


def token_regex(token: str) -> re.Pattern[str]:
    """Regex dopasowujący token na granicy słowa z obu stron (bez dopasowań podciągu)."""
    parts = [re.escape(c) if c.isalnum() else "[-_ .]?" for c in token.lower()]
    return re.compile(r"(?<![a-z0-9])" + "".join(parts) + r"(?![a-z0-9])")


def contains_token(text: str, token: str) -> bool:
    return bool(token and text and token_regex(token).search(text.lower()))
