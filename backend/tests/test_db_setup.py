"""開発用DBを変更せず、SQLiteの設定・接続・FastAPI依存関係を検証する。"""

from pathlib import Path

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.core.config import Settings, settings
from app.db import database_url
from app.db.session import DatabaseConfigurationError, get_db, get_engine
from app.main import app
from scripts.check_db import main as check_db_main


@pytest.fixture(autouse=True)
def isolated_engine(monkeypatch: pytest.MonkeyPatch):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(settings, "database_url", SecretStr("sqlite:///:memory:"))
    yield
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()


def test_health_does_not_open_database(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "database_url", SecretStr("invalid-url"))
    response = TestClient(app).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert get_engine.cache_info().currsize == 0


def test_default_database_does_not_depend_on_working_directory(monkeypatch, tmp_path) -> None:
    data_dir = tmp_path / "project" / "data"
    monkeypatch.setattr(database_url, "DATA_DIR", data_dir)
    monkeypatch.setattr(settings, "database_url", None)
    monkeypatch.chdir(tmp_path)
    engine = get_engine()
    assert Path(engine.url.database) == data_dir / "app.db"
    assert data_dir.is_dir()
    with engine.connect() as connection:
        assert connection.execute(text("SELECT 1")).scalar_one() == 1


@pytest.mark.parametrize("env_name", ["SHIKAKU_DATABASE_URL", "DATABASE_URL"])
def test_database_url_reads_dotenv_and_environment_takes_precedence(
    monkeypatch, tmp_path, env_name
) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(f"{env_name}=sqlite:///from-file.db\n", encoding="utf-8")
    monkeypatch.delenv("SHIKAKU_DATABASE_URL", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    from_file = Settings(_env_file=env_file)
    assert from_file.database_url.get_secret_value() == "sqlite:///from-file.db"
    monkeypatch.setattr(settings, "database_url", from_file.database_url)
    assert database_url.get_database_url() == "sqlite:///from-file.db"

    monkeypatch.setenv(env_name, "sqlite:///from-environment.db")
    from_environment = Settings(_env_file=env_file)
    assert from_environment.database_url.get_secret_value() == "sqlite:///from-environment.db"


def test_environment_alias_overrides_canonical_dotenv_value(monkeypatch, tmp_path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text("SHIKAKU_DATABASE_URL=sqlite:///from-file.db\n", encoding="utf-8")
    monkeypatch.delenv("SHIKAKU_DATABASE_URL", raising=False)
    monkeypatch.setenv("DATABASE_URL", "sqlite:///from-environment.db")
    configured = Settings(_env_file=env_file)
    assert configured.database_url.get_secret_value() == "sqlite:///from-environment.db"


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://test_user:secret@localhost/test_db",
        "sqlite+aiosqlite:///:memory:",
    ],
)
def test_unsupported_driver_is_rejected_without_echoing_url(monkeypatch, url) -> None:
    monkeypatch.setattr(settings, "database_url", SecretStr(url))
    with pytest.raises(DatabaseConfigurationError, match="DATABASE_URL") as error:
        get_engine()
    assert url not in str(error.value)


def test_malformed_url_does_not_echo_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "database_url", SecretStr("bad-secret-password"))
    with pytest.raises(DatabaseConfigurationError) as error:
        get_engine()
    assert "bad-secret-password" not in str(error.value)


def test_engine_is_lazy_reused_and_does_not_create_tables(monkeypatch, tmp_path) -> None:
    db_file = tmp_path / "lazy.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    first = get_engine()
    assert first is get_engine()
    assert not db_file.exists()
    assert inspect(first).get_table_names() == []
    assert db_file.exists()


def test_foreign_keys_enabled_on_independent_api_connections(monkeypatch, tmp_path) -> None:
    db_file = tmp_path / "connections.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    with get_engine().connect() as first, get_engine().connect() as second:
        assert first.connection.driver_connection is not second.connection.driver_connection
        assert first.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
        assert second.execute(text("PRAGMA foreign_keys")).scalar_one() == 1


def test_fastapi_session_can_read_memory_database_from_worker_thread() -> None:
    with get_engine().begin() as connection:
        connection.execute(text("CREATE TABLE probe (value INTEGER NOT NULL)"))
        connection.execute(text("INSERT INTO probe VALUES (42)"))

    probe_app = FastAPI()

    @probe_app.get("/probe")
    def probe(db: Session = Depends(get_db)):
        return {"value": db.execute(text("SELECT value FROM probe")).scalar_one()}

    with TestClient(probe_app) as client:
        assert client.get("/probe").json() == {"value": 42}
        assert client.get("/probe").json() == {"value": 42}


def test_check_db_succeeds_with_sqlite(capsys) -> None:
    assert check_db_main() == 0
    output = capsys.readouterr()
    assert "SQLite接続成功" in output.out
    assert "foreign_keys -> 1" in output.out
    assert output.err == ""


def test_check_db_invalid_url_returns_2_without_echoing_secret(monkeypatch, capsys) -> None:
    secret = "bad-secret-password"
    monkeypatch.setattr(settings, "database_url", SecretStr(secret))
    assert check_db_main() == 2
    assert secret not in capsys.readouterr().err


def test_check_db_unwritable_path_returns_1(monkeypatch, tmp_path, capsys) -> None:
    # 親フォルダが存在しないファイルを指定するとSQLiteは接続できない。
    db_file = tmp_path / "missing-parent" / "private.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    assert check_db_main() == 1
    output = capsys.readouterr()
    assert str(db_file) not in output.err
    assert "DATABASE_URL" in output.err
