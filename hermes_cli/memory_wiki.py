"""Deterministic, read-only domain logic for the dashboard Memory Wiki."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any, Iterator


_SESSION_PAGE_SIZE = 500
_MAX_SCAN_ROWS = 10_000
_MAX_DAY_PAGE_SIZE = _MAX_SCAN_ROWS
_MAX_DAY_OFFSET = _MAX_SCAN_ROWS


def _safe_timestamp(value: Any) -> float | None:
    """Return a finite, platform-representable Unix timestamp or ``None``."""
    try:
        timestamp = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(timestamp) or timestamp <= 0:
        return None
    try:
        datetime.fromtimestamp(timestamp, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None
    return timestamp


def day_key(timestamp: float) -> str:
    """Return the UTC calendar date for a valid Unix timestamp."""
    safe_timestamp = _safe_timestamp(timestamp)
    if safe_timestamp is None:
        raise ValueError("timestamp must be finite and platform-representable")
    return datetime.fromtimestamp(safe_timestamp, tz=timezone.utc).date().isoformat()


def iter_session_rows(
    db: Any,
    *,
    page_size: int = _SESSION_PAGE_SIZE,
    max_rows: int = _MAX_SCAN_ROWS,
) -> Iterator[dict[str, Any]]:
    """Yield bounded lightweight history from one consistent DB snapshot."""
    if page_size < 1:
        raise ValueError("page_size must be positive")
    if max_rows < 1:
        return

    with db.read_snapshot() as snapshot:
        offset = 0
        while offset < max_rows:
            batch_limit = min(page_size, max_rows - offset)
            rows = snapshot.list_sessions_rich(
                limit=batch_limit,
                offset=offset,
                include_children=True,
                project_compression_tips=False,
                include_archived=True,
                compact_rows=True,
            )
            if not rows:
                return
            yield from rows
            offset += len(rows)
            if len(rows) < batch_limit:
                return


def list_days(db: Any, limit: int = 90) -> list[dict[str, Any]]:
    """Group bounded session history by UTC start date, newest day first."""
    if limit < 1:
        return []

    buckets: dict[str, dict[str, Any]] = {}
    for session in iter_session_rows(db):
        started_at = _safe_timestamp(session.get("started_at"))
        if started_at is None:
            continue
        date = day_key(started_at)
        if date not in buckets and len(buckets) >= limit:
            # list_sessions_rich is ordered by started_at DESC, so once a new
            # older day falls outside the requested window, later rows cannot
            # contribute to the retained buckets.
            break
        bucket = buckets.setdefault(
            date,
            {
                "date": date,
                "session_count": 0,
                "message_count": 0,
                "sources": set(),
                "last_active": 0.0,
            },
        )
        bucket["session_count"] += 1
        bucket["message_count"] += int(session.get("message_count") or 0)
        source = session.get("source")
        if source:
            bucket["sources"].add(source)
        last_active = _safe_timestamp(session.get("last_active")) or started_at
        bucket["last_active"] = max(float(bucket["last_active"]), last_active)

    days = sorted(buckets.values(), key=lambda item: item["date"], reverse=True)[:limit]
    for day in days:
        day["sources"] = sorted(day["sources"])
    return days


def get_day(
    db: Any,
    date: str,
    *,
    limit: int = _MAX_DAY_PAGE_SIZE,
    offset: int = 0,
) -> dict[str, Any] | None:
    """Return one bounded page of lightweight evidence for a UTC date."""
    if limit < 1 or limit > _MAX_DAY_PAGE_SIZE:
        raise ValueError(f"limit must be between 1 and {_MAX_DAY_PAGE_SIZE}")
    if offset < 0 or offset > _MAX_DAY_OFFSET:
        raise ValueError(f"offset must be between 0 and {_MAX_DAY_OFFSET}")

    sessions: list[dict[str, Any]] = []
    session_count = 0
    message_count = 0
    sources: set[str] = set()
    scanned_rows = 0
    passed_target_date = False

    for row in iter_session_rows(db):
        scanned_rows += 1
        started_at = _safe_timestamp(row.get("started_at"))
        if started_at is None:
            continue
        row_date = day_key(started_at)
        if row_date > date:
            continue
        if row_date < date:
            # Rows are newest-first. Once history passes the target day, there
            # can be no later match, whether or not the target existed.
            passed_target_date = True
            break

        session_count += 1
        row_message_count = int(row.get("message_count") or 0)
        message_count += row_message_count
        source = row.get("source")
        if source:
            sources.add(str(source))

        if session_count <= offset or len(sessions) >= limit:
            continue
        sessions.append(
            {
                "id": row.get("id"),
                "title": row.get("title") or row.get("id"),
                "source": row.get("source"),
                "model": row.get("model"),
                "started_at": started_at,
                "last_active": _safe_timestamp(row.get("last_active")) or started_at,
                "message_count": row_message_count,
                "preview": row.get("preview") or "",
            }
        )

    if session_count == 0:
        return None

    returned = len(sessions)
    truncated = scanned_rows >= _MAX_SCAN_ROWS and not passed_target_date
    return {
        "date": date,
        "summary": {
            "session_count": session_count,
            "message_count": message_count,
            "sources": sorted(sources),
        },
        "pagination": {
            "limit": limit,
            "offset": offset,
            "returned": returned,
            "total": session_count,
            "has_more": offset + returned < session_count,
            "scan_limit": _MAX_SCAN_ROWS,
            "truncated": truncated,
        },
        "sessions": sessions,
    }
