"""Endpointy modułu `users` (patrz API.md)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api", tags=["users"])
