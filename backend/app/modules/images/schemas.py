"""Schematy Pydantic v2 modułu `images` (metadane zdjęć bez danych binarnych)."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

ImageItemType = Literal["component", "device", "listing", "instruction"]


class ImageMeta(BaseModel):
    """Metadane zdjęcia z atrybucją (dla zdjęć z wolnych licencji)."""

    id: int
    item_type: ImageItemType
    item_id: int
    mime_type: str
    size_bytes: int
    author: str | None
    license: str | None
    source_url: str | None
    uploaded_by: str
    created_at: datetime
    # Ścieżka do pobrania pliku (`GET /api/images/{id}?v=…`, `v` zmienia się po resecie bazy).
    url: str
