"""Tests for deterministic, read-only Memory Wiki domain logic."""

from contextlib import contextmanager
from datetime import datetime, timezone

from hermes_state import SessionDB


def _utc_timestamp(value: str) -> float:
    return datetime.fromisoformat(value).replace(tzinfo=timezone.utc).timestamp()


def _import_session(db, session_id, source, title, started_at, messages):
    result = db.import_sessions(
        [
            {
                "id": session_id,
                "source": source,
                "title": title,
                "started_at": started_at,
                "messages": messages,
            }
        ]
    )
    assert result["ok"] is True


class _PagedSessionDB:
    def __init__(self, rows):
        self.rows = rows
        self.calls = []

    def list_sessions_rich(self, **kwargs):
        self.calls.append(kwargs)
        offset = kwargs["offset"]
        limit = kwargs["limit"]
        return self.rows[offset : offset + limit]

    @contextmanager
    def read_snapshot(self):
        yield self


def test_iter_session_rows_keeps_one_snapshot_while_pages_are_consumed(tmp_path):
    from hermes_cli.memory_wiki import iter_session_rows

    db_path = tmp_path / "state.db"
    reader = SessionDB(db_path=db_path)
    writer = SessionDB(db_path=db_path)
    try:
        for index in range(4):
            _import_session(
                reader,
                f"original-{index}",
                "cli",
                f"Original {index}",
                float(100 - index),
                [],
            )

        rows = iter_session_rows(reader, page_size=2)
        first_page = [next(rows), next(rows)]
        _import_session(writer, "inserted-newest", "cli", "Inserted", 1_000.0, [])
        remaining = list(rows)

        assert [row["id"] for row in first_page + remaining] == [
            "original-0",
            "original-1",
            "original-2",
            "original-3",
        ]
    finally:
        writer.close()
        reader.close()


def test_iter_session_rows_pages_raw_history_exactly_once():
    from hermes_cli.memory_wiki import iter_session_rows

    rows = [{"id": f"session-{index}"} for index in range(5)]
    db = _PagedSessionDB(rows)

    assert list(iter_session_rows(db, page_size=2)) == rows
    assert [call["offset"] for call in db.calls] == [0, 2, 4]
    assert all(call["include_children"] is True for call in db.calls)
    assert all(call["include_archived"] is True for call in db.calls)
    assert all(call["project_compression_tips"] is False for call in db.calls)


def test_iter_session_rows_enforces_the_scan_budget():
    from hermes_cli.memory_wiki import _MAX_SCAN_ROWS, iter_session_rows

    rows = [{"id": f"session-{index}"} for index in range(_MAX_SCAN_ROWS + 50)]
    db = _PagedSessionDB(rows)

    scanned = list(iter_session_rows(db, page_size=3_000))

    assert len(scanned) == _MAX_SCAN_ROWS
    assert db.calls[-1]["limit"] == _MAX_SCAN_ROWS


def test_memory_wiki_skips_non_finite_and_out_of_range_timestamps():
    from hermes_cli.memory_wiki import get_day, list_days

    valid = _utc_timestamp("2026-07-22T08:00:00")
    rows = [
        {"id": "infinite", "started_at": float("inf"), "last_active": float("inf")},
        {"id": "nan", "started_at": float("nan"), "last_active": float("nan")},
        {"id": "huge", "started_at": 1e300, "last_active": 1e300},
        {
            "id": "valid",
            "source": "cli",
            "started_at": valid,
            "last_active": valid,
            "message_count": 1,
        },
    ]

    assert list_days(_PagedSessionDB(rows)) == [
        {
            "date": "2026-07-22",
            "session_count": 1,
            "message_count": 1,
            "sources": ["cli"],
            "last_active": valid,
        }
    ]
    detail = get_day(_PagedSessionDB(rows), "2026-07-22")
    assert detail is not None
    assert [row["id"] for row in detail["sessions"]] == ["valid"]


def test_list_days_and_get_day_stop_at_the_500_row_scan_budget():
    from hermes_cli.memory_wiki import _MAX_SCAN_ROWS, get_day, list_days

    started_at = _utc_timestamp("2026-07-22T08:00:00")
    rows = [
        {
            "id": f"session-{index}",
            "source": "cli",
            "started_at": started_at,
            "last_active": started_at,
            "message_count": 1,
        }
        for index in range(_MAX_SCAN_ROWS + 3)
    ]
    rows[_MAX_SCAN_ROWS - 3]["id"] = "older-archived"
    rows[_MAX_SCAN_ROWS - 2]["id"] = "older-child"
    rows[_MAX_SCAN_ROWS - 1]["id"] = "older-compression-continuation"
    rows[_MAX_SCAN_ROWS]["id"] = "past-scan-budget"

    days_db = _PagedSessionDB(rows)
    detail_db = _PagedSessionDB(rows)
    days = list_days(days_db, limit=30)
    detail = get_day(detail_db, "2026-07-22", limit=3, offset=_MAX_SCAN_ROWS - 3)

    assert days[0]["session_count"] == _MAX_SCAN_ROWS
    assert days[0]["message_count"] == _MAX_SCAN_ROWS
    assert detail is not None
    assert detail["summary"]["session_count"] == _MAX_SCAN_ROWS
    assert {session["id"] for session in detail["sessions"]} == {
        "older-archived",
        "older-child",
        "older-compression-continuation",
    }
    assert detail["pagination"] == {
        "limit": 3,
        "offset": _MAX_SCAN_ROWS - 3,
        "returned": 3,
        "total": _MAX_SCAN_ROWS,
        "has_more": False,
        "scan_limit": _MAX_SCAN_ROWS,
        "truncated": True,
    }
    assert len(days_db.calls) == 1
    assert len(detail_db.calls) == 1


def test_get_day_marks_truncated_when_target_day_crosses_scan_boundary():
    from hermes_cli.memory_wiki import _MAX_SCAN_ROWS, get_day

    newer_started_at = _utc_timestamp("2026-07-23T08:00:00")
    target_started_at = _utc_timestamp("2026-07-22T08:00:00")
    rows = [
        {
            "id": f"newer-{index}",
            "source": "cli",
            "started_at": newer_started_at,
            "last_active": newer_started_at,
            "message_count": 1,
        }
        for index in range(_MAX_SCAN_ROWS - 1)
    ] + [
        {
            "id": "target-visible",
            "source": "cli",
            "started_at": target_started_at,
            "last_active": target_started_at,
            "message_count": 1,
        },
        {
            "id": "target-hidden-past-scan-boundary",
            "source": "cli",
            "started_at": target_started_at,
            "last_active": target_started_at,
            "message_count": 1,
        },
    ]

    detail = get_day(_PagedSessionDB(rows), "2026-07-22", limit=3, offset=0)

    assert detail is not None
    assert [session["id"] for session in detail["sessions"]] == ["target-visible"]
    assert detail["pagination"] == {
        "limit": 3,
        "offset": 0,
        "returned": 1,
        "total": 1,
        "has_more": False,
        "scan_limit": _MAX_SCAN_ROWS,
        "truncated": True,
    }


def test_list_days_groups_sessions_by_utc_start_date(tmp_path):
    from hermes_cli.memory_wiki import list_days

    db = SessionDB(db_path=tmp_path / "state.db")
    try:
        _import_session(
            db,
            "session-a",
            "discord",
            "Morning work",
            _utc_timestamp("2026-07-22T08:00:00"),
            [
                {
                    "role": "user",
                    "content": "First request",
                    "timestamp": _utc_timestamp("2026-07-22T08:05:00"),
                },
                {
                    "role": "assistant",
                    "content": "First response",
                    "timestamp": _utc_timestamp("2026-07-22T08:06:00"),
                },
            ],
        )

        _import_session(
            db,
            "session-b",
            "cli",
            "Evening work",
            _utc_timestamp("2026-07-22T20:00:00"),
            [
                {
                    "role": "user",
                    "content": "Second request",
                    "timestamp": _utc_timestamp("2026-07-22T20:30:00"),
                }
            ],
        )

        _import_session(
            db,
            "session-c",
            "cron",
            "Next day",
            _utc_timestamp("2026-07-23T01:00:00"),
            [
                {
                    "role": "user",
                    "content": "Third request",
                    "timestamp": _utc_timestamp("2026-07-23T01:10:00"),
                }
            ],
        )

        assert list_days(db, limit=30) == [
            {
                "date": "2026-07-23",
                "session_count": 1,
                "message_count": 1,
                "sources": ["cron"],
                "last_active": _utc_timestamp("2026-07-23T01:10:00"),
            },
            {
                "date": "2026-07-22",
                "session_count": 2,
                "message_count": 3,
                "sources": ["cli", "discord"],
                "last_active": _utc_timestamp("2026-07-22T20:30:00"),
            },
        ]
    finally:
        db.close()


def test_get_day_returns_lightweight_sessions_newest_first(tmp_path):
    from hermes_cli.memory_wiki import get_day

    db = SessionDB(db_path=tmp_path / "state.db")
    try:
        _import_session(
            db,
            "morning",
            "discord",
            "Morning work",
            _utc_timestamp("2026-07-22T08:00:00"),
            [
                {
                    "role": "user",
                    "content": "Morning request",
                    "timestamp": _utc_timestamp("2026-07-22T08:05:00"),
                }
            ],
        )
        _import_session(
            db,
            "evening",
            "cli",
            "Evening work",
            _utc_timestamp("2026-07-22T20:00:00"),
            [
                {
                    "role": "user",
                    "content": "Evening request",
                    "timestamp": _utc_timestamp("2026-07-22T20:05:00"),
                },
                {
                    "role": "assistant",
                    "content": "Evening response",
                    "timestamp": _utc_timestamp("2026-07-22T20:06:00"),
                },
            ],
        )

        assert get_day(db, "2026-07-22") == {
            "date": "2026-07-22",
            "summary": {
                "session_count": 2,
                "message_count": 3,
                "sources": ["cli", "discord"],
            },
            "pagination": {
                "limit": 500,
                "offset": 0,
                "returned": 2,
                "total": 2,
                "has_more": False,
                "scan_limit": 500,
                "truncated": False,
            },
            "sessions": [
                {
                    "id": "evening",
                    "title": "Evening work",
                    "source": "cli",
                    "model": None,
                    "started_at": _utc_timestamp("2026-07-22T20:00:00"),
                    "last_active": _utc_timestamp("2026-07-22T20:06:00"),
                    "message_count": 2,
                    "preview": "Evening request",
                },
                {
                    "id": "morning",
                    "title": "Morning work",
                    "source": "discord",
                    "model": None,
                    "started_at": _utc_timestamp("2026-07-22T08:00:00"),
                    "last_active": _utc_timestamp("2026-07-22T08:05:00"),
                    "message_count": 1,
                    "preview": "Morning request",
                },
            ],
        }
    finally:
        db.close()


def test_list_days_includes_raw_archived_and_child_history_once(tmp_path):
    from hermes_cli.memory_wiki import list_days

    db = SessionDB(db_path=tmp_path / "state.db")
    try:
        result = db.import_sessions(
            [
                {
                    "id": "root",
                    "source": "discord",
                    "started_at": _utc_timestamp("2026-07-22T08:00:00"),
                    "messages": [
                        {
                            "role": "user",
                            "content": "Root message",
                            "timestamp": _utc_timestamp("2026-07-22T08:01:00"),
                        }
                    ],
                },
                {
                    "id": "child",
                    "source": "delegate",
                    "parent_session_id": "root",
                    "started_at": _utc_timestamp("2026-07-22T09:00:00"),
                    "messages": [
                        {
                            "role": "user",
                            "content": "Child request",
                            "timestamp": _utc_timestamp("2026-07-22T09:01:00"),
                        },
                        {
                            "role": "assistant",
                            "content": "Child response",
                            "timestamp": _utc_timestamp("2026-07-22T09:02:00"),
                        },
                    ],
                },
                {
                    "id": "archived",
                    "source": "cli",
                    "started_at": _utc_timestamp("2026-07-22T10:00:00"),
                    "messages": [
                        {
                            "role": "user",
                            "content": "Archived message",
                            "timestamp": _utc_timestamp("2026-07-22T10:01:00"),
                        }
                    ],
                },
            ]
        )
        assert result["ok"] is True
        child = db.get_session("child")
        assert child is not None
        assert child["parent_session_id"] == "root"
        assert db.set_session_archived("archived", True) is True

        assert list_days(db, limit=30) == [
            {
                "date": "2026-07-22",
                "session_count": 3,
                "message_count": 4,
                "sources": ["cli", "delegate", "discord"],
                "last_active": _utc_timestamp("2026-07-22T10:01:00"),
            }
        ]
    finally:
        db.close()
