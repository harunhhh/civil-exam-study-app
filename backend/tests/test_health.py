"""起動確認・準備確認APIと開発環境の最低限の自動テスト。"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import inspect

from app.core.config import settings
from app.core.error_messages import DATABASE_UNAVAILABLE
from app.db.session import get_engine
from app.main import app

client = TestClient(app)


def test_health_returns_ok() -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_openapi_includes_health() -> None:
    response = client.get("/openapi.json")
    assert response.status_code == 200
    assert "/api/health" in response.json()["paths"]


def test_ready_checks_current_database_schema(tmp_path, monkeypatch) -> None:
    path = tmp_path / "ready.db"
    database_url = f"sqlite:///{path.as_posix()}"
    monkeypatch.setenv("SHIKAKU_DATABASE_URL", database_url)
    monkeypatch.setattr(settings, "database_url", SecretStr(database_url))
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "head")
    try:
        response = TestClient(app).get("/api/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ready"}
    finally:
        get_engine().dispose()
        get_engine.cache_clear()


def test_ready_rejects_unprepared_database_without_changing_it(tmp_path, monkeypatch) -> None:
    path = tmp_path / "empty.db"
    database_url = f"sqlite:///{path.as_posix()}"
    monkeypatch.setattr(settings, "database_url", SecretStr(database_url))
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    try:
        response = TestClient(app).get("/api/ready")
        assert response.status_code == 503
        assert response.json() == {"detail": DATABASE_UNAVAILABLE}
        with get_engine().connect() as connection:
            assert inspect(connection).get_table_names() == []
    finally:
        get_engine().dispose()
        get_engine.cache_clear()


def test_cors_allows_vite_localhost() -> None:
    response = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_cors_does_not_allow_arbitrary_origin() -> None:
    response = client.get("/api/health", headers={"Origin": "https://example.invalid"})
    assert "access-control-allow-origin" not in response.headers
