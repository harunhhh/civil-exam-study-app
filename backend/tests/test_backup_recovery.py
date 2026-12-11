"""最新マイグレーション・WALの架空DBをバックアップし、別DBでAPIを再開する。"""

import shutil
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db import database_url
from app.db.session import get_db
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.main import create_app
from app.models import Blank, BlankImage, Question, QuestionImage
from scripts import backup_db, seed_demo


def snapshot(path):
    """全テーブルの値を比較する。テーブル名はSQLiteのスキーマから取得する。"""
    with sqlite3.connect(path) as connection:
        tables = connection.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        ).fetchall()
        return {
            name: connection.execute(
                'SELECT * FROM "' + name.replace('"', '""') + '" ORDER BY rowid'
            ).fetchall()
            for (name,) in tables
        }


def test_wal_backup_restores_all_tables_and_authenticated_learning(tmp_path, monkeypatch):
    source = tmp_path / "source.db"
    backups = tmp_path / "backups"
    restored = tmp_path / "restored.db"
    monkeypatch.setenv("SHIKAKU_DATABASE_URL", f"sqlite:///{source.as_posix()}")
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{source.as_posix()}"))
    monkeypatch.setattr(settings, "backup_dir", backups)
    source_data = tmp_path / "source-data"
    restored_data = tmp_path / "restored-data"
    (source_data / "images").mkdir(parents=True)
    problem_image = b"fictional problem image"
    answer_image = b"fictional answer image"
    (source_data / "images/problem.png").write_bytes(problem_image)
    (source_data / "images/answer.png").write_bytes(answer_image)
    monkeypatch.setattr(database_url, "DATA_DIR", source_data)
    command.upgrade(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")), "head")
    engine = create_engine(f"sqlite:///{source.as_posix()}")
    enable_sqlite_foreign_keys(engine)
    try:
        with Session(engine) as db:
            seed_demo.seed(db, datetime.now(UTC))
            question_id = db.scalar(
                select(Question.question_id).where(Question.deleted_at.is_(None)).limit(1)
            )
            blank_id = db.scalar(
                select(Blank.blank_id).where(Blank.question_id == question_id).limit(1)
            )
            problem = QuestionImage(question_id=question_id, image_path="images/problem.png")
            answer = BlankImage(blank_id=blank_id, image_path="images/answer.png")
            db.add_all([problem, answer])
            db.commit()
            problem_image_id, answer_image_id = problem.question_image_id, answer.blank_image_id
        # 接続を維持し、未チェックポイントのコミットがWALにある状態で取得する。
        with sqlite3.connect(source) as writer:
            assert writer.execute("PRAGMA journal_mode=WAL").fetchone()[0] == "wal"
            writer.execute("PRAGMA wal_autocheckpoint=0")
            writer.execute(
                "UPDATE users SET name=? WHERE login_id=?", ("復元確認", "learner1@example.com")
            )
            writer.commit()
            assert Path(str(source) + "-wal").stat().st_size > 0
            expected = snapshot(source)
            assert backup_db.run(force=True) == 0
            [(_, saved)] = backup_db.list_backups(backups)
            assert snapshot(saved / "app.db") == expected
            # バックアップ後の変更が復元候補へ混入しないことも確認する。
            writer.execute(
                "UPDATE users SET name=? WHERE login_id=?", ("保存後の変更", "learner1@example.com")
            )
            writer.commit()
        shutil.copy2(saved / "app.db", restored)
        shutil.copytree(saved / "images", restored_data / "images")
        monkeypatch.setattr("app.db.quiz.DATA_DIR", restored_data)
        assert snapshot(restored) == expected
        assert snapshot(source) != expected
        with sqlite3.connect(restored) as connection:
            assert connection.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
            assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
        restored_engine = create_engine(
            f"sqlite:///{restored.as_posix()}", connect_args={"check_same_thread": False}
        )
        enable_sqlite_foreign_keys(restored_engine)
        app = create_app()

        def restored_db():
            with Session(restored_engine) as db:
                yield db

        app.dependency_overrides[get_db] = restored_db
        try:
            with TestClient(app) as client:
                origin = {"Origin": "http://testserver"}
                response = client.post(
                    "/api/auth/login",
                    json={"email": "learner1@example.com", "password": seed_demo.DEMO_PASSWORD},
                    headers=origin,
                )
                assert response.status_code == 200
                assert response.json()["email"] == "learner1@example.com"
                problem_response = client.get(
                    f"/api/questions/{question_id}/images/{problem_image_id}"
                )
                assert problem_response.status_code == 200
                assert problem_response.content == problem_image
                answer_response = client.get(f"/api/blank-images/{answer_image_id}")
                assert answer_response.status_code == 200
                assert answer_response.content == answer_image
                history = client.get("/api/me/answers?per_page=100").json()
                assert history["total"] > 0
                quiz = client.post(
                    "/api/quiz-sessions", json={"grade": 2, "count": 1}, headers=origin
                )
                assert quiz.status_code == 200
                question = quiz.json()["questions"][0]
                answered = client.post(
                    "/api/answers",
                    json={"question_id": question["question_id"], "answers": []},
                    headers=origin,
                )
                assert answered.status_code == 200
                assert client.get("/api/me/answers").json()["total"] > history["total"]
        finally:
            restored_engine.dispose()
    finally:
        engine.dispose()


def test_corrupt_source_does_not_replace_existing_backup(tmp_path, monkeypatch):
    source = tmp_path / "corrupt.db"
    source.write_bytes(b"not a SQLite database")
    backups = tmp_path / "backups"
    backups.mkdir()
    existing = backups / "app-20260101-000000.db"
    existing.write_bytes(b"preserve existing backup")
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{source.as_posix()}"))
    monkeypatch.setattr(settings, "backup_dir", backups)
    assert backup_db.run(force=True) == 1
    assert existing.read_bytes() == b"preserve existing backup"
    assert [path for _, path in backup_db.list_backups(backups)] == [existing]
