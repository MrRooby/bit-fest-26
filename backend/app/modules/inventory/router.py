"""Endpointy modułu `inventory` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["inventory"])
