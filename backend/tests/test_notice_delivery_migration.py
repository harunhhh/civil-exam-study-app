"""配信の識別列追加で旧受験・回答・採点行を変更しない。実DBは使用しない。"""

import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr

from app.core.config import settings


def test_notice_delivery_migration_preserves_old_rows_and_guards_downgrade(tmp_path, monkeypatch):
    path = tmp_path / "notice-deliveries.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "c8d9e0f1a2b3")
    now = "2026-11-06 00:00:00"
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (1,'fake@example.com','test','learner','x')"
        )
        db.execute(
            "INSERT INTO questions (question_id,grade,year,number,text) VALUES (1,2,2026,1,'old question')"
        )
        db.execute(
            "INSERT INTO blanks (blank_id,question_id,label,correct_answer) VALUES (1,1,'a','correct')"
        )
        db.execute(
            "INSERT INTO mock_exams (mock_exam_id,title,grade,time_limit_minutes,created_at,updated_at) VALUES (1,'old exam','2',135,?,?)",
            (now, now),
        )
        db.execute(
            "INSERT INTO mock_exam_questions (mock_exam_id,question_id,order_num) VALUES (1,1,1)"
        )
        db.execute(
            "INSERT INTO mock_exam_sections (mock_exam_id,section_key,time_limit_minutes,slot_count) VALUES (1,'main',135,1)"
        )
        db.execute(
            "INSERT INTO mock_exam_items (mock_exam_id,section_key,order_num,question_id) VALUES (1,'main',1,1)"
        )
        db.execute(
            "INSERT INTO announcements (announcement_id,title,content,created_at,mock_exam_id) VALUES (1,'old notice','keep',?,1)",
            (now,),
        )
        db.execute(
            "INSERT INTO answer_logs (answer_log_id,user_id,blank_id,answer,is_correct,answered_at,mock_exam_id) VALUES (1,1,1,'saved answer',1,?,1)",
            (now,),
        )
        db.execute(
            "INSERT INTO peer_reviews (peer_review_id,answer_log_id,mock_exam_id,reviewer_user_id,is_correct,comment,reviewed_at) VALUES (1,1,1,1,1,'keep comment',?)",
            (now,),
        )
        db.execute(
            "INSERT INTO mock_exam_attempts (attempt_id,mock_exam_id,user_id,section_key,state,answers,started_at,expires_at,version) VALUES ('old',1,1,'main','{}','{\"0\":{\"1\":\"saved answer\"}}',?,?,3)",
            (now, now),
        )
        tables = (
            "mock_exams",
            "mock_exam_questions",
            "mock_exam_sections",
            "mock_exam_items",
            "announcements",
            "answer_logs",
            "peer_reviews",
            "mock_exam_attempts",
        )
        columns = {
            table: [row[1] for row in db.execute(f'PRAGMA table_info("{table}")')]
            for table in tables
        }
        before = {table: db.execute(f'SELECT * FROM "{table}"').fetchall() for table in tables}
    command.upgrade(config, "d9e0f1a2b3c4")
    with sqlite3.connect(path) as db:
        for table in tables:
            projection = ",".join(columns[table])
            assert db.execute(f'SELECT {projection} FROM "{table}"').fetchall() == before[table]
        assert db.execute(
            "SELECT announcement_id,source_mock_exam_id FROM mock_exams"
        ).fetchall() == [(None, None)]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        db.execute(
            "INSERT INTO mock_exams (mock_exam_id,title,grade,time_limit_minutes,created_at,updated_at,announcement_id,source_mock_exam_id) VALUES (2,'delivery','2',135,?,?,1,1)",
            (now, now),
        )
    with pytest.raises(RuntimeError, match="お知らせ別"):
        command.downgrade(config, "c8d9e0f1a2b3")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT COUNT(*) FROM mock_exams").fetchone()[0] == 2
        db.execute("DELETE FROM mock_exams WHERE mock_exam_id=2")
    command.downgrade(config, "c8d9e0f1a2b3")
    with sqlite3.connect(path) as db:
        for table in tables:
            assert db.execute(f'SELECT * FROM "{table}"').fetchall() == before[table]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
