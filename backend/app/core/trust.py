"""Rangi zaufania treści wyliczane z punktów zaufania (`trust_points`, patrz DB.md i API.md)."""

from typing import Literal

TrustRank = Literal["new", "confirmed", "trusted", "verified"]

# Progi od najwyższego: (minimalne punkty zaufania, ranga).
TRUST_RANK_THRESHOLDS: tuple[tuple[int, TrustRank], ...] = (
    (100, "verified"),
    (50, "trusted"),
    (10, "confirmed"),
    (0, "new"),
)

TRUST_RANK_LABELS: dict[TrustRank, str] = {
    "new": "Nowe",
    "confirmed": "Potwierdzone",
    "trusted": "Zaufane",
    "verified": "Zweryfikowane",
}


def trust_rank(trust_points: int) -> TrustRank:
    """Zwraca rangę zaufania dla podanej liczby punktów zaufania."""
    for minimum, rank in TRUST_RANK_THRESHOLDS:
        if trust_points >= minimum:
            return rank
    return "new"
