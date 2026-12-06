"""Deterministyczny scoring kandydatów (0–100) z twardymi odrzuceniami."""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .partnum import contains_token, family

ALLOWED_MIME = {"image/jpeg", "image/png", "image/webp"}
BAD_WORDS = ("logo", "icon", "pinout", "schematic", "diagram", "datasheet", "chart", "graph",
             "flag", "portrait", "block diagram", "screenshot", "map of", "wiring")
GOOD_WORDS = ("ic", "chip", "microcontroller", "dip", "smd", "qfp", "pcb", "board", "transistor",
              "capacitor", "module", "soc", "die", "package", "regulator", "amplifier")
BAD_CATEGORIES = ("geograph", "roads", "villages", "communes", "people", "portraits", "buildings",
                  "churches", "trains", "aircraft", "automobiles")
GOOD_CATEGORIES = ("integrated circuits", "electronic components", "microcontrollers",
                   "printed circuit boards", "semiconductors", "sensors")
_LIC_OK = re.compile(r"^(cc0|public domain|pd(\b|-)|cc[ -]by(-sa)?[ -][234]\.\d)", re.I)
_LIC_BAD = re.compile(r"(-nc|-nd|\bnc\b|\bnd\b|fair use|non-?free|all rights)", re.I)


def license_ok(lic: str | None) -> bool:
    lic = (lic or "").strip()
    return bool(lic) and bool(_LIC_OK.match(lic)) and not _LIC_BAD.search(lic)


@dataclass
class Candidate:
    title: str
    image_url: str
    source_url: str
    license: str = ""
    author: str = ""
    mime: str = ""
    width: int = 0
    height: int = 0
    description: str = ""
    categories: list[str] = field(default_factory=list)
    # kontekst z precyzyjnego źródła (artykuł Wikipedii, kategoria Commons) + premia za takie źródło
    context: str = ""
    context_bonus: int = 0
    source: str = "commons"
    score: int = 0
    reasons: list[str] = field(default_factory=list)


def hard_reject(c: Candidate) -> str | None:
    if c.mime not in ALLOWED_MIME:
        return f"mime:{c.mime or 'none'}"
    if not license_ok(c.license):
        return f"license:{c.license or 'none'}"
    if not (c.author or "").strip():
        return "no-author"
    if c.width < 200 or c.height < 200:
        return "too-small"
    if max(c.width, c.height) / max(1, min(c.width, c.height)) > 3:
        return "aspect"
    for cat in c.categories:
        low = cat.lower()
        for w in BAD_CATEGORIES:
            if re.search(rf"(?<![a-z]){w}(?![a-z])", low):
                return f"category:{cat}"
    title = c.title.lower()
    for w in BAD_WORDS:
        if re.search(rf"(?<![a-z]){re.escape(w)}", title):
            return f"keyword:{w}"
    return None


def score(c: Candidate, part_number: str, manufacturer: str = "") -> int:
    """Wypełnia c.score/c.reasons. Brak numeru/rodziny w tytule lub opisie => max 30."""
    reasons: list[str] = []
    pts = 0
    rej = hard_reject(c)
    if rej:
        c.score, c.reasons = 0, [f"reject:{rej}"]
        return 0
    title, desc = c.title, f"{c.description} {c.context}"
    fam = family(part_number)
    matched = False
    if contains_token(title, part_number):
        pts += 55; matched = True; reasons.append("pn-in-title")
    elif fam and contains_token(title, fam):
        pts += 50; matched = True; reasons.append("family-in-title")
    if contains_token(desc, part_number):
        pts += 25 if matched else 30; matched = True; reasons.append("pn-in-desc")
    elif fam and contains_token(desc, fam):
        pts += 15 if matched else 22; matched = True; reasons.append("family-in-desc")
    if not matched:
        c.score, c.reasons = min(pts, 30), reasons + ["no-part-match"]
        return c.score
    if c.context_bonus and c.context and (contains_token(c.context, part_number) or (fam and contains_token(c.context, fam))):
        pts += c.context_bonus; reasons.append(f"context:{c.source}")
    text = f"{title} {desc}".lower()
    kw = sum(1 for w in GOOD_WORDS if re.search(rf"(?<![a-z]){w}(?![a-z])", text))
    pts += min(kw * 5, 15)
    if kw: reasons.append(f"keywords:{kw}")
    good_cat = [cat for cat in c.categories if any(g in cat.lower() for g in GOOD_CATEGORIES)]
    if good_cat:
        pts += 12; reasons.append("electronics-category")
    if manufacturer and manufacturer.lower().split()[0] in text:
        pts += 8; reasons.append("manufacturer")
    if max(c.width, c.height) >= 640:
        pts += 5; reasons.append("resolution")
    if c.mime == "image/jpeg":
        pts += 2
    # bez żadnego kontekstu elektronicznego (słowo kluczowe / kategoria) nie ufamy samemu numerowi
    if not kw and not good_cat:
        pts = min(pts, 50); reasons.append("no-electronics-context")
    if len(re.sub(r"[^a-z0-9]", "", part_number.lower())) < 5 and not good_cat and kw < 2:
        pts -= 20; reasons.append("short-pn-penalty")
    c.score, c.reasons = max(0, min(pts, 100)), reasons
    return c.score
