"""Wspólne stronicowanie list: parametry `limit`/`offset`, odpowiedź z `total`."""

from typing import Annotated, Generic, TypeVar

from fastapi import Depends, Query
from pydantic import BaseModel

from app.core.config import get_settings

T = TypeVar("T")


class PageParams(BaseModel):
    limit: int
    offset: int


def page_params(
    limit: Annotated[int | None, Query(ge=1)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PageParams:
    settings = get_settings()
    resolved = settings.page_default_limit if limit is None else min(limit, settings.page_max_limit)
    return PageParams(limit=resolved, offset=offset)


Paging = Annotated[PageParams, Depends(page_params)]


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int
