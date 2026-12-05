"""Endpointy modułu `images` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["images"])
