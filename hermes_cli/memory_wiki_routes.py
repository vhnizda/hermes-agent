"""FastAPI routes for the deterministic, read-only Memory Wiki."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import date as calendar_date
from typing import Any

from fastapi import APIRouter, HTTPException, Query

from hermes_cli.memory_wiki import (
    _MAX_DAY_OFFSET,
    _MAX_DAY_PAGE_SIZE,
    get_day,
    list_days,
)


OpenSessionDB = Callable[[str | None], Any]


def create_memory_wiki_router(open_db: OpenSessionDB) -> APIRouter:
    """Build the Memory Wiki router with an injectable profile-aware DB opener."""
    router = APIRouter(prefix="/api/memory-wiki", tags=["memory-wiki"])

    @router.get("/days")
    async def get_days(
        limit: int = Query(default=90, ge=1, le=365),
        profile: str | None = None,
    ) -> dict[str, Any]:
        def query() -> dict[str, Any]:
            db = open_db(profile)
            if db is None:
                return {"days": []}
            try:
                return {"days": list_days(db, limit=limit)}
            finally:
                db.close()

        return await asyncio.to_thread(query)

    @router.get("/days/{date}")
    async def get_day_detail(
        date: str,
        profile: str | None = None,
        limit: int = Query(default=_MAX_DAY_PAGE_SIZE, ge=1, le=_MAX_DAY_PAGE_SIZE),
        offset: int = Query(default=0, ge=0, le=_MAX_DAY_OFFSET),
    ) -> dict[str, Any]:
        try:
            parsed_date = calendar_date.fromisoformat(date)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Date must use YYYY-MM-DD") from exc
        if parsed_date.isoformat() != date:
            raise HTTPException(status_code=400, detail="Date must use YYYY-MM-DD")

        def query() -> dict[str, Any] | None:
            db = open_db(profile)
            if db is None:
                return None
            try:
                return get_day(db, date, limit=limit, offset=offset)
            finally:
                db.close()

        detail = await asyncio.to_thread(query)
        if detail is None:
            raise HTTPException(status_code=404, detail="Memory Wiki day not found")
        return detail

    return router
