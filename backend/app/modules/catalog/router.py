"""Endpointy modułu `catalog` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["catalog"])
