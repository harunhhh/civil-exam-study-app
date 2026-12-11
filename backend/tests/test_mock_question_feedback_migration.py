import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr

from app.core.config import settings


def test_question_feedback_migration_preserves_attempt_and_blocks_lossy_downgrade(
    tmp_path, monkeypatch
):
    path = tmp_path / "question-feedback.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "c6d0e4f8a123")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (1,'fake@example.com','架空','learner','dummy')"
        )
        db.execute(
            "INSERT INTO mock_exams (mock_exam_id,title,grade,time_limit_minutes,created_at,updated_at) VALUES (1,'架空','2',135,'2026-10-29','2026-10-29')"
        )
        db.execute(
            "INSERT INTO mock_exam_attempts (attempt_id,mock_exam_id,user_id,section_key,state,answers,started_at,expires_at,finished_at) VALUES ('fixture',1,1,'main','{\"title\":\"架空\",\"units\":[],\"versions\":{}}','{}','2026-10-29','2026-10-29','2026-10-29')"
        )
        columns = [row[1] for row in db.execute("pragma table_info(mock_exam_attempts)")]
        before = db.execute("SELECT * FROM mock_exam_attempts").fetchall()
        db.commit()
    command.upgrade(config, "head")
    with sqlite3.connect(path) as db:
        assert (
            db.execute("SELECT " + ",".join(columns) + " FROM mock_exam_attempts").fetchall()
            == before
        )
        assert db.execute("pragma foreign_key_check").fetchall() == []
        db.execute(
            "INSERT INTO mock_question_feedback (feedback_id,attempt_id,unit_index,content,reviewed_at) VALUES (1,'fixture',0,'{}','2026-10-29')"
        )
        db.commit()
    with pytest.raises(RuntimeError, match="問題別フィードバック"):
        command.downgrade(config, "c6d0e4f8a123")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT count(*) FROM mock_question_feedback").fetchone()[0] == 1
