"""一次論理削除の移行は既存行を保ち、削除状態を失う巻き戻しを拒否する。"""

import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr

from app.core.config import settings


def test_primary_soft_delete_upgrade_and_guarded_downgrade(tmp_path, monkeypatch):
    path = tmp_path / "primary-soft-delete.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path.as_posix()}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "d3e4f5a6b7c8")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (1,'test@example.com','test','learner','unused')"
        )
        db.execute(
            "INSERT INTO first_exam_questions (id,grade,year,number,text,choice_1,choice_2,choice_3,choice_4,correct_choice,image_file) VALUES (1,2,2026,1,'test','A','B','C','D',1,'images/test.png')"
        )
        db.execute(
            "INSERT INTO first_exam_answer_logs (user_id,question_id,selected_choice,is_correct) VALUES (1,1,1,1)"
        )
        before = db.execute("SELECT * FROM first_exam_questions").fetchall()
        logs = db.execute("SELECT * FROM first_exam_answer_logs").fetchall()
    command.upgrade(config, "head")
    command.upgrade(config, "head")
    command.check(config)
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT * FROM first_exam_questions").fetchall() == [(*before[0], None)]
        assert db.execute("SELECT * FROM first_exam_answer_logs").fetchall() == logs
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        db.execute("UPDATE first_exam_questions SET deleted_at='2026-10-30 00:00:00' WHERE id=1")
    with pytest.raises(RuntimeError, match="削除済みの一次問題"):
        command.downgrade(config, "d3e4f5a6b7c8")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT deleted_at FROM first_exam_questions").fetchone()[0]
        assert db.execute("SELECT * FROM first_exam_answer_logs").fetchall() == logs
        db.execute("UPDATE first_exam_questions SET deleted_at=NULL WHERE id=1")
    command.downgrade(config, "d3e4f5a6b7c8")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT * FROM first_exam_questions").fetchall() == before
        assert db.execute("SELECT * FROM first_exam_answer_logs").fetchall() == logs
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
