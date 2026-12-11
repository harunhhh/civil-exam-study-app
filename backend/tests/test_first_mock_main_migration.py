"""main適用済みDBと旧模試DBからの統合を検証する。"""

import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from pydantic import SecretStr

from app.core.config import settings


def config_for(tmp_path, monkeypatch):
    path = tmp_path / "main-mock.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path}"))
    return path, Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))


def test_main_primary_questions_and_answers_survive_mock_branch_upgrade(tmp_path, monkeypatch):
    path, config = config_for(tmp_path, monkeypatch)
    command.upgrade(config, "a1b2c3d4e5f6")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (1,'fake@example.com','架空','learner','x')"
        )
        db.execute(
            "INSERT INTO first_exam_questions (id,grade,year,number,text,choice_1,choice_2,choice_3,choice_4,correct_choice) VALUES (1,2,2026,1,'架空','A','B','C','D',1)"
        )
        db.execute(
            "INSERT INTO first_exam_answer_logs (user_id,question_id,selected_choice,is_correct) VALUES (1,1,1,1)"
        )
        before = {
            (
                table,
                tuple(row[1] for row in db.execute(f'PRAGMA table_info("{table}")')),
            ): db.execute(f'SELECT * FROM "{table}"').fetchall()
            for table in ["first_exam_questions", "first_exam_answer_logs", "users"]
        }
        db.commit()
    command.upgrade(config, "head")
    with sqlite3.connect(path) as db:
        for (table, columns), rows in before.items():
            names = ",".join(f'"{column}"' for column in columns)
            assert db.execute(f'SELECT {names} FROM "{table}"').fetchall() == rows
        assert db.execute("SELECT version_num FROM alembic_version").fetchall() == [
            (ScriptDirectory.from_config(config).get_current_head(),)
        ]
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        assert "exam_type" not in {row[1] for row in db.execute("PRAGMA table_info(questions)")}
    command.check(config)


def test_legacy_primary_data_stops_before_main_drops_any_source_data(tmp_path, monkeypatch):
    path, config = config_for(tmp_path, monkeypatch)
    command.upgrade(config, "f3a7b1c5d890")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO questions (question_id,grade,year,number,text,exam_type,question_type) VALUES (1,2,2026,1,'架空の旧一次','first','choice')"
        )
        before = db.execute("SELECT * FROM questions").fetchall()
        db.commit()
    with pytest.raises(RuntimeError, match="旧形式の一次問題"):
        command.upgrade(config, "head")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT * FROM questions").fetchall() == before
        assert db.execute("SELECT version_num FROM alembic_version").fetchall() == [
            ("f3a7b1c5d890",)
        ]
        assert (
            db.execute("SELECT count(*) FROM sqlite_master WHERE name='_questions_new'").fetchone()[
                0
            ]
            == 0
        )
