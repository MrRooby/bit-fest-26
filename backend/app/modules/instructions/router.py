"""Endpointy modułu `instructions` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["instructions"])
