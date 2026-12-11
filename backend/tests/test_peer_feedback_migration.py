"""既存の採点結果とコメントを変えずに本人確認状態を追加する。"""

import sqlite3
from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import SecretStr

from app.core.config import settings


def test_feedback_migration_keeps_existing_reviews_and_comments(tmp_path, monkeypatch):
    path = tmp_path / "feedback.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "b5c9d3e7f012")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (2,'fixture@example.com','架空','learner','dummy'),(3,'grader@example.com','架空採点者','learner','dummy')"
        )
        db.execute(
            "INSERT INTO questions (question_id,grade,year,number,text,question_type) VALUES (101,1,2020,1,'架空の設問','short_answer')"
        )
        db.execute(
            "INSERT INTO blanks (blank_id,question_id,label,correct_answer) VALUES (101,101,'A','模範解答')"
        )
        db.execute(
            "INSERT INTO mock_exams (mock_exam_id,title,grade,time_limit_minutes,created_at,updated_at) VALUES (1,'架空模試','1',165,'2026-10-29','2026-10-29')"
        )
        db.execute(
            "INSERT INTO answer_logs (answer_log_id,user_id,blank_id,answer,is_correct,answered_at,mock_exam_id) VALUES (101,2,101,'既存の回答',1,'2026-10-29',1)"
        )
        db.execute(
            "INSERT INTO peer_reviews (peer_review_id,answer_log_id,mock_exam_id,reviewer_user_id,is_correct,comment,reviewed_at) VALUES (1,101,1,3,1,'既存の採点コメント','2026-10-29 00:00:00')"
        )
        columns = [row[1] for row in db.execute("pragma table_info(peer_reviews)")]
        before = db.execute("select * from peer_reviews").fetchall()
        db.commit()
    command.upgrade(config, "head")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT " + ",".join(columns) + " FROM peer_reviews").fetchall() == before
        assert db.execute("SELECT feedback_seen_at FROM peer_reviews").fetchall() == [(None,)]
        assert db.execute("pragma foreign_key_check").fetchall() == []
