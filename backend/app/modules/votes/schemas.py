"""Schematy Pydantic v2 modułu `votes` (punkty zaufania treści)."""

from typing import Literal

from pydantic import BaseModel, Field

from app.core.trust import TrustRank

VoteItemType = Literal["component", "device", "listing"]


class VoteRequest(BaseModel):
    """Na co głosuję (albo z czego cofam głos)."""

    item_type: VoteItemType
    item_id: int = Field(ge=1)


class VoteResult(BaseModel):
    """Stan treści po głosie: nowe punkty zaufania i ranga."""

    item_type: VoteItemType
    item_id: int
    # Waga mojego głosu (przy cofnięciu: odjęta waga).
    weight: int
    voted: bool
    trust_points: int
    trust_rank: TrustRank
