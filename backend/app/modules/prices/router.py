"""Endpointy modułu `prices` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["prices"])
