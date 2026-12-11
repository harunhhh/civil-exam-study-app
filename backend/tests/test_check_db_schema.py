"""接続確認と構造確認を区別し、不足していてもDBを自動変更しない。"""

import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import create_engine

from app.core.config import settings
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from scripts import check_db


def dump(path):
    connection = sqlite3.connect(path)
    try:
        return list(connection.iterdump())
    finally:
        connection.close()


@pytest.mark.parametrize(
    "state", ["empty", "old_revision", "missing_column", "missing_table", "latest"]
)
def test_schema_check_rejects_unprepared_db_without_modification(
    tmp_path, monkeypatch, capsys, state
):
    path = tmp_path / "dummy.db"
    monkeypatch.setenv("SHIKAKU_DATABASE_URL", f"sqlite:///{path.as_posix()}")
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path.as_posix()}"))
    if state != "empty":
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        command.upgrade(config, "head")
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    enable_sqlite_foreign_keys(engine)
    monkeypatch.setattr(check_db, "get_engine", lambda: engine)
    try:
        with engine.begin() as connection:
            if state == "old_revision":
                connection.exec_driver_sql("UPDATE alembic_version SET version_num='311f025a2c3d'")
            elif state == "missing_column":
                connection.exec_driver_sql("ALTER TABLE users DROP COLUMN name")
            elif state == "missing_table":
                connection.exec_driver_sql("DROP TABLE reports")
        before = dump(path)
        assert check_db.main(check_schema=True) == (0 if state == "latest" else 1)
        output = capsys.readouterr()
        if state == "latest":
            assert "DB構造確認成功" in output.out
        else:
            assert "DB担当" in output.err
            assert "自動更新は行っていません" in output.err
        assert dump(path) == before
        assert check_db.main() == 0
    finally:
        engine.dispose()
