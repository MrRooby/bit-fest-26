"""Endpointy modułu `listings` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["listings"])
