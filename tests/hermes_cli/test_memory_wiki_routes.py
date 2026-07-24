"""API contract tests for the read-only Memory Wiki router."""

import pytest
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from hermes_state import SessionDB


def test_days_route_returns_grouped_history(tmp_path):
    from hermes_cli.memory_wiki_routes import create_memory_wiki_router

    db_path = tmp_path / "state.db"
    db = SessionDB(db_path=db_path)
    try:
        result = db.import_sessions(
            [
                {
                    "id": "restored-session",
                    "source": "discord",
                    "title": "Restoration",
                    "started_at": 1784707200.0,
                    "messages": [
                        {
                            "role": "user",
                            "content": "Restore Alice",
                            "timestamp": 1784707500.0,
                        }
                    ],
                }
            ]
        )
        assert result["ok"] is True
    finally:
        db.close()

    def open_db(_profile):
        return SessionDB(db_path=db_path)

    app = FastAPI()
    app.include_router(create_memory_wiki_router(open_db))
    client = TestClient(app)

    response = client.get("/api/memory-wiki/days")

    assert response.status_code == 200
    assert response.json() == {
        "days": [
            {
                "date": "2026-07-22",
                "session_count": 1,
                "message_count": 1,
                "sources": ["discord"],
                "last_active": 1784707500.0,
            }
        ]
    }


def test_day_route_returns_session_evidence(tmp_path):
    from hermes_cli.memory_wiki_routes import create_memory_wiki_router

    db_path = tmp_path / "state.db"
    db = SessionDB(db_path=db_path)
    try:
        result = db.import_sessions(
            [
                {
                    "id": "restored-session",
                    "source": "discord",
                    "title": "Restoration",
                    "started_at": 1784707200.0,
                    "messages": [
                        {
                            "role": "user",
                            "content": "Restore Alice",
                            "timestamp": 1784707500.0,
                        }
                    ],
                }
            ]
        )
        assert result["ok"] is True
    finally:
        db.close()

    def open_db(_profile):
        return SessionDB(db_path=db_path)

    app = FastAPI()
    app.include_router(create_memory_wiki_router(open_db))
    client = TestClient(app)

    response = client.get("/api/memory-wiki/days/2026-07-22")

    assert response.status_code == 200
    assert response.json() == {
        "date": "2026-07-22",
        "summary": {
            "session_count": 1,
            "message_count": 1,
            "sources": ["discord"],
        },
        "pagination": {
            "limit": 500,
            "offset": 0,
            "returned": 1,
            "total": 1,
            "has_more": False,
            "scan_limit": 500,
            "truncated": False,
        },
        "sessions": [
            {
                "id": "restored-session",
                "title": "Restoration",
                "source": "discord",
                "model": None,
                "started_at": 1784707200.0,
                "last_active": 1784707500.0,
                "message_count": 1,
                "preview": "Restore Alice",
            }
        ],
    }


def test_day_route_validates_pagination_bounds(tmp_path):
    from hermes_cli.memory_wiki_routes import create_memory_wiki_router

    db_path = tmp_path / "state.db"
    SessionDB(db_path=db_path).close()

    app = FastAPI()
    app.include_router(create_memory_wiki_router(lambda _profile: SessionDB(db_path=db_path)))
    client = TestClient(app)

    assert client.get("/api/memory-wiki/days/2026-07-22?limit=501").status_code == 422
    assert client.get("/api/memory-wiki/days/2026-07-22?offset=501").status_code == 422
    assert client.get("/api/memory-wiki/days?limit=31").status_code == 422


def test_unknown_day_returns_404(tmp_path):
    from hermes_cli.memory_wiki_routes import create_memory_wiki_router

    db_path = tmp_path / "state.db"
    db = SessionDB(db_path=db_path)
    db.close()

    def open_db(_profile):
        return SessionDB(db_path=db_path)

    app = FastAPI()
    app.include_router(create_memory_wiki_router(open_db))
    client = TestClient(app)

    response = client.get("/api/memory-wiki/days/2026-07-22")

    assert response.status_code == 404
    assert response.json() == {"detail": "Memory Wiki day not found"}


def test_absent_state_storage_is_read_only_empty_history():
    from hermes_cli.memory_wiki_routes import create_memory_wiki_router

    app = FastAPI()
    app.include_router(create_memory_wiki_router(lambda _profile: None))
    client = TestClient(app)

    assert client.get("/api/memory-wiki/days").json() == {"days": []}
    detail = client.get("/api/memory-wiki/days/2026-07-22")
    assert detail.status_code == 404
    assert detail.json() == {"detail": "Memory Wiki day not found"}


def test_malformed_day_returns_400(tmp_path):
    from hermes_cli.memory_wiki_routes import create_memory_wiki_router

    db_path = tmp_path / "state.db"
    db = SessionDB(db_path=db_path)
    db.close()

    def open_db(_profile):
        return SessionDB(db_path=db_path)

    app = FastAPI()
    app.include_router(create_memory_wiki_router(open_db))
    client = TestClient(app)

    response = client.get("/api/memory-wiki/days/2026-02-30")

    assert response.status_code == 400
    assert response.json() == {"detail": "Date must use YYYY-MM-DD"}


def test_dashboard_memory_wiki_opener_uses_existing_state_read_only(tmp_path, monkeypatch):
    from hermes_cli import web_server
    import hermes_state

    db_path = tmp_path / "state.db"
    SessionDB(db_path=db_path).close()
    before = {
        path.name: (path.stat().st_size, path.stat().st_mtime_ns)
        for path in tmp_path.iterdir()
    }
    monkeypatch.setattr(hermes_state, "DEFAULT_DB_PATH", db_path)

    db = web_server._open_memory_wiki_db_for_profile(None)
    try:
        assert db is not None
        assert db.read_only is True
        from hermes_cli.memory_wiki import list_days

        assert list_days(db) == []
    finally:
        db.close()

    after = {
        path.name: (path.stat().st_size, path.stat().st_mtime_ns)
        for path in tmp_path.iterdir()
    }
    assert after == before


def test_dashboard_memory_wiki_opener_fails_closed_for_wal_without_shm(
    tmp_path, monkeypatch
):
    from hermes_cli import web_server
    import hermes_state

    db_path = tmp_path / "state.db"
    SessionDB(db_path=db_path).close()
    (tmp_path / "state.db-wal").write_bytes(b"uncheckpointed")
    monkeypatch.setattr(hermes_state, "DEFAULT_DB_PATH", db_path)

    with pytest.raises(HTTPException) as exc_info:
        web_server._open_memory_wiki_db_for_profile(None)

    assert exc_info.value.status_code == 503


def test_dashboard_memory_wiki_opener_fails_closed_when_source_changes_during_copy(
    tmp_path, monkeypatch
):
    from hermes_cli import web_server
    import hermes_state

    db_path = tmp_path / "state.db"
    SessionDB(db_path=db_path).close()
    monkeypatch.setattr(hermes_state, "DEFAULT_DB_PATH", db_path)
    original_copy2 = web_server.shutil.copy2
    copied_main = False

    def copy2_and_mutate(src, dst, *args, **kwargs):
        nonlocal copied_main
        result = original_copy2(src, dst, *args, **kwargs)
        if Path(src) == db_path and not copied_main:
            copied_main = True
            with db_path.open("ab") as handle:
                handle.write(b"changed")
        return result

    monkeypatch.setattr(web_server.shutil, "copy2", copy2_and_mutate)

    with pytest.raises(HTTPException) as exc_info:
        web_server._open_memory_wiki_db_for_profile(None)

    assert exc_info.value.status_code == 503
    assert "changed while creating read-only snapshot" in exc_info.value.detail


def test_dashboard_memory_wiki_opener_reads_existing_live_wal_without_new_files(
    tmp_path, monkeypatch
):
    from hermes_cli import web_server
    from hermes_cli.memory_wiki import list_days
    import hermes_state

    db_path = tmp_path / "state.db"
    writer = SessionDB(db_path=db_path)
    try:
        result = writer.import_sessions(
            [
                {
                    "id": "live-wal-session",
                    "source": "discord",
                    "started_at": 1784707200.0,
                    "messages": [],
                }
            ]
        )
        assert result["ok"] is True
        before_names = {path.name for path in tmp_path.iterdir()}
        assert {"state.db-wal", "state.db-shm"}.issubset(before_names)
        monkeypatch.setattr(hermes_state, "DEFAULT_DB_PATH", db_path)

        reader = web_server._open_memory_wiki_db_for_profile(None)
        try:
            assert reader is not None
            assert reader.immutable is True
            assert [day["date"] for day in list_days(reader)] == ["2026-07-22"]
        finally:
            reader.close()

        assert {path.name for path in tmp_path.iterdir()} == before_names
    finally:
        writer.close()


def test_dashboard_mounts_daily_log_routes_as_get_only():
    from hermes_cli import web_server

    methods_by_path = {
        route.path: set(route.methods or set())
        for route in web_server.app.routes
        if route.path.startswith("/api/memory-wiki")
    }

    assert methods_by_path == {
        "/api/memory-wiki/days": {"GET"},
        "/api/memory-wiki/days/{date}": {"GET"},
    }
