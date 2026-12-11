"""バックアップのスクリプトのテスト。一時フォルダの SQLite を使い、本物の DB には触れない。"""

import sqlite3
from datetime import date, datetime
from pathlib import Path

import pytest
from pydantic import SecretStr
from sqlalchemy import create_engine, insert

import app.models  # noqa: F401  全テーブルを Base.metadata に登録する
from app.core.config import settings
from app.db.base import Base
from app.models import ExamDate, User
from scripts import backup_db, purge_deleted
from scripts.backup_db import JST, add_months, list_backups, run

# 日本時間 2026-10-13 10:00
NOW = datetime(2026, 10, 13, 10, 0, tzinfo=JST)


@pytest.fixture
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> dict[str, Path]:
    db = tmp_path / "app.db"
    backups = tmp_path / "backups"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db.as_posix()}"))
    monkeypatch.setattr(settings, "backup_dir", backups)
    monkeypatch.setattr(settings, "backup_generations", 6)
    engine = create_engine(f"sqlite:///{db.as_posix()}")
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(
            insert(User).values(
                login_id="dummy@example.com", name="ダミー", role="learner", password_hash="x"
            )
        )
    engine.dispose()
    return {"db": db, "backups": backups}


def put_old_backup(directory: Path, taken_at: datetime) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"app-{taken_at.strftime('%Y%m%d-%H%M%S')}.db").write_bytes(b"old")


def add_exam_date(db: Path, exam_date: date) -> None:
    engine = create_engine(f"sqlite:///{db.as_posix()}")
    with engine.begin() as conn:
        conn.execute(insert(ExamDate).values(name="ダミー試験", exam_date=exam_date))
    engine.dispose()


def test_first_run_takes_backup_with_same_data(env: dict[str, Path]) -> None:
    assert run(now=NOW) == 0
    [(_, path)] = list_backups(env["backups"])
    with sqlite3.connect(path / "app.db") as conn:
        assert conn.execute("SELECT login_id FROM users").fetchall() == [("dummy@example.com",)]
    assert not list(env["backups"].glob("*.tmp"))


def test_skips_when_recent_backup_and_no_exam(env: dict[str, Path]) -> None:
    put_old_backup(env["backups"], datetime(2026, 9, 1, 2, 0, tzinfo=JST))
    assert run(now=NOW) == 0
    assert len(list_backups(env["backups"])) == 1


def test_takes_backup_after_two_months(env: dict[str, Path]) -> None:
    put_old_backup(env["backups"], datetime(2026, 8, 13, 2, 0, tzinfo=JST))
    assert run(now=NOW) == 0
    assert len(list_backups(env["backups"])) == 2


def test_takes_backup_the_day_after_exam(env: dict[str, Path]) -> None:
    put_old_backup(env["backups"], datetime(2026, 10, 1, 2, 0, tzinfo=JST))
    add_exam_date(env["db"], date(2026, 10, 12))
    assert run(now=NOW) == 0
    assert len(list_backups(env["backups"])) == 2


def test_exam_today_is_not_enough(env: dict[str, Path]) -> None:
    # 試験の当日ではなく翌日に取る（試験までの学習が終わった状態を残すため）
    put_old_backup(env["backups"], datetime(2026, 10, 1, 2, 0, tzinfo=JST))
    add_exam_date(env["db"], date(2026, 10, 13))
    assert run(now=NOW) == 0
    assert len(list_backups(env["backups"])) == 1


def test_keeps_only_latest_six(env: dict[str, Path]) -> None:
    for month in range(1, 8):  # 7件の古いバックアップ
        put_old_backup(env["backups"], datetime(2026, month, 1, 2, 0, tzinfo=JST))
    assert run(force=True, now=NOW) == 0
    kept = [taken_at.date() for taken_at, _ in list_backups(env["backups"])]
    assert len(kept) == 6
    assert kept[0] == date(2026, 3, 1)  # 1月・2月の分が消える
    assert kept[-1] == date(2026, 10, 13)


def test_dry_run_takes_nothing(env: dict[str, Path]) -> None:
    assert run(dry_run=True, now=NOW) == 0
    assert not env["backups"].exists() or list_backups(env["backups"]) == []


def test_other_files_are_not_removed(env: dict[str, Path]) -> None:
    env["backups"].mkdir()
    manual = env["backups"] / "手で置いたファイル.db"
    manual.write_bytes(b"x")
    for month in range(1, 8):
        put_old_backup(env["backups"], datetime(2026, month, 1, 2, 0, tzinfo=JST))
    run(force=True, now=NOW)
    assert manual.exists()


@pytest.mark.parametrize(
    ("start", "expected"),
    [
        (date(2026, 8, 13), date(2026, 10, 13)),
        (date(2026, 12, 31), date(2027, 2, 28)),
        (date(2027, 12, 31), date(2028, 2, 29)),  # うるう年
    ],
)
def test_add_months(start: date, expected: date) -> None:
    assert add_months(start, 2) == expected


def test_purge_stops_when_backup_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(backup_db, "run", lambda **_: 1)
    called = []
    monkeypatch.setattr(purge_deleted, "purge", lambda *a, **k: called.append(1))
    assert purge_deleted.main([]) == 1
    assert called == []
