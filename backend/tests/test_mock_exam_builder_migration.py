"""既存模擬試験の時間・問題順・採点者・回答を移行前後で保持する。"""

import sqlite3
from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import SecretStr

from app.core.config import settings


def test_existing_exam_order_and_related_rows_survive_upgrade(tmp_path, monkeypatch):
    path = tmp_path / "old-mock-exam.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "f7d1e5a6b012")
    now = "2026-10-28 00:00:00"
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (1,'fake@example.com','架空','learner','x')"
        )
        db.execute(
            "INSERT INTO questions (question_id,grade,year,number,text) VALUES (101,2,2026,1,'架空1'),(102,2,2026,2,'架空2')"
        )
        db.execute(
            "INSERT INTO blanks (blank_id,question_id,label,correct_answer) VALUES (101,101,'イ','架空')"
        )
        db.execute(
            "INSERT INTO mock_exams (mock_exam_id,title,grade,time_limit_minutes,reviewer_user_id,created_at,updated_at) VALUES (1,'既存模試','2',177,1,?,?)",
            (now, now),
        )
        # ID順ではなく、元の出題順が移ることを確認する。
        db.execute(
            "INSERT INTO mock_exam_questions (mock_exam_id,question_id,order_num) VALUES (1,102,1),(1,101,2)"
        )
        db.execute(
            "INSERT INTO answer_logs (user_id,blank_id,answer,is_correct,answered_at,mock_exam_id) VALUES (1,101,'回答',1,?,1)",
            (now,),
        )
        db.commit()
        before = {
            table: db.execute(f'SELECT * FROM "{table}" ORDER BY rowid').fetchall()
            for table in (
                "mock_exams",
                "mock_exam_questions",
                "users",
                "questions",
                "blanks",
                "answer_logs",
            )
        }
        columns = {
            table: [row[1] for row in db.execute(f'PRAGMA table_info("{table}")')]
            for table in before
        }
    command.upgrade(config, "head")
    with sqlite3.connect(path) as db:
        for table, rows in before.items():
            if "exam_type" in columns[table]:
                index = columns[table].index("exam_type")
                rows = [row[:index] + row[index + 1 :] for row in rows]
            projection = ",".join(column for column in columns[table] if column != "exam_type")
            assert (
                db.execute(f'SELECT {projection} FROM "{table}" ORDER BY rowid').fetchall() == rows
            )
        assert db.execute("SELECT exam_stage FROM mock_exams").fetchall() == [("2",)]
        assert db.execute(
            "SELECT section_key,time_limit_minutes,slot_count FROM mock_exam_sections"
        ).fetchall() == [("main", 177, 2)]
        assert db.execute(
            "SELECT question_id FROM mock_exam_items ORDER BY order_num"
        ).fetchall() == [(102,), (101,)]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"

        db.execute(
            "INSERT INTO first_exam_questions (id,grade,year,number,text,choice_1,choice_2,choice_3,choice_4,correct_choice) VALUES (103,2,2026,1,'架空の一次','A','B','C','D',1)"
        )
        assert (
            db.execute(
                "SELECT COUNT(*) FROM first_exam_questions WHERE grade=2 AND year=2026 AND number=1"
            ).fetchone()[0]
            == 1
        )
