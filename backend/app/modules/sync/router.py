"""Endpointy modułu `sync` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["sync"])
