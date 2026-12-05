"""Endpointy modułu `votes` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["votes"])
