"""Endpointy modułu `forum` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["forum"])
