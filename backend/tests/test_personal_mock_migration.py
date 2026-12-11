"""個人用受験の区分追加で既存の回答・期限・版を保持する。"""

import json
import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr

from app.core.config import settings


def test_personal_migration_keeps_assigned_attempt_and_refuses_lossy_downgrade(
    tmp_path, monkeypatch
):
    path = tmp_path / "personal.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "a4b8c2d6e901")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (1,'fake@example.com','架空','learner','x')"
        )
        db.execute(
            "INSERT INTO mock_exams (mock_exam_id,title,grade,time_limit_minutes,created_at,updated_at) VALUES (1,'架空','2',130,'2026-10-29','2026-10-29')"
        )
        db.execute(
            "INSERT INTO mock_exam_attempts (attempt_id,mock_exam_id,user_id,section_key,state,answers,started_at,expires_at,version) VALUES ('existing',1,1,'main',?,?,'2026-10-29 00:00:00','2026-10-29 02:10:00',3)",
            (
                json.dumps({"title": "架空", "units": [], "versions": {}}),
                json.dumps({"0": {"1": "保存回答"}}),
            ),
        )
        columns = [row[1] for row in db.execute("pragma table_info(mock_exam_attempts)")]
        before = db.execute("select * from mock_exam_attempts").fetchall()
        db.commit()
    command.upgrade(config, "head")
    with sqlite3.connect(path) as db:
        assert (
            db.execute("SELECT " + ",".join(columns) + " FROM mock_exam_attempts").fetchall()
            == before
        )
        assert db.execute("SELECT purpose FROM mock_exam_attempts").fetchall() == [("assigned",)]
        db.execute(
            "INSERT INTO mock_exam_attempts (attempt_id,mock_exam_id,user_id,section_key,purpose,state,answers,started_at,expires_at,version) SELECT 'personal',mock_exam_id,user_id,section_key,'personal',state,'{}',started_at,expires_at,1 FROM mock_exam_attempts WHERE attempt_id='existing'"
        )
        db.commit()
        assert db.execute("pragma foreign_key_check").fetchall() == []
    with pytest.raises(RuntimeError, match="個人採点の受験記録"):
        command.downgrade(config, "a4b8c2d6e901")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT count(*) FROM mock_exam_attempts").fetchone()[0] == 2
