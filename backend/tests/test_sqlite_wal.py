"""SQLiteのファイルDBがWALになり、読み込み中でも書き込みを確定できることを実DB上で検証。"""

from unittest.mock import Mock

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError

from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.db.sqlite_wal import enable_sqlite_wal


def _engine(path, wal: bool):
    # 待ち時間を短くし、待たされたらすぐ「database is locked」になるようにする
    engine = create_engine(f"sqlite:///{path}", connect_args={"timeout": 0.2})
    enable_sqlite_foreign_keys(engine)
    if wal:
        enable_sqlite_wal(engine)
    return engine


def _commit_while_reading(engine) -> None:
    """1つ目の接続が読み込みの途中のまま、2つ目の接続で書き込みを確定する。"""
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE IF NOT EXISTS t (id INTEGER PRIMARY KEY)"))
        connection.execute(text("INSERT INTO t DEFAULT VALUES"))
    with engine.connect() as reader, engine.connect() as writer:
        reader.exec_driver_sql("BEGIN")
        reader.execute(text("SELECT count(*) FROM t")).scalar_one()
        writer.execute(text("INSERT INTO t DEFAULT VALUES"))
        writer.commit()
        reader.rollback()


def test_file_db_uses_wal_and_keeps_foreign_keys(tmp_path) -> None:
    engine = _engine(tmp_path / "app.db", wal=True)
    with engine.connect() as connection:
        assert connection.execute(text("PRAGMA journal_mode")).scalar_one() == "wal"
        assert connection.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
    engine.dispose()


def test_commit_does_not_wait_for_readers_with_wal(tmp_path) -> None:
    engine = _engine(tmp_path / "app.db", wal=True)
    _commit_while_reading(engine)
    engine.dispose()


def test_commit_waits_for_readers_without_wal(tmp_path) -> None:
    # WALにしないと、読み込みの途中の接続があるあいだは書き込みを確定できない（前の状態の確認）
    engine = _engine(tmp_path / "app.db", wal=False)
    with pytest.raises(OperationalError, match="database is locked"):
        _commit_while_reading(engine)
    engine.dispose()


def test_memory_db_is_unchanged() -> None:
    engine = create_engine("sqlite:///:memory:")
    enable_sqlite_wal(engine)
    with engine.connect() as connection:
        assert connection.execute(text("PRAGMA journal_mode")).scalar_one() == "memory"
    engine.dispose()


def test_non_sqlite_engine_is_ignored() -> None:
    fake_engine = Mock()
    fake_engine.dialect.name = "postgresql"
    enable_sqlite_wal(fake_engine)  # PostgreSQLにPRAGMAを実行しない
