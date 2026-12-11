"""旧重複IDの各適用状態から全データを保持して単一headへ移行する。"""

import sqlite3
import warnings
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from pydantic import SecretStr

from app.core.config import settings

ROOT = Path(__file__).resolve().parents[1]
# マイグレーションを足すたびにテストを直さなくてよいよう、head は Alembic から読む。
HEAD = ScriptDirectory.from_config(Config(str(ROOT / "alembic.ini"))).get_current_head()


def snapshot(db):
    result = {}
    for (table,) in db.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name!='alembic_version' ORDER BY name"
    ):
        columns = [row[1] for row in db.execute(f'PRAGMA table_info("{table}")')]
        result[table] = (columns, db.execute(f'SELECT * FROM "{table}" ORDER BY rowid').fetchall())
    return result


def assert_preserved(db, before):
    for table, (columns, rows) in before.items():
        names = ",".join(f'"{column}"' for column in columns)
        assert db.execute(f'SELECT {names} FROM "{table}" ORDER BY rowid').fetchall() == rows
    assert db.execute("PRAGMA foreign_key_check").fetchall() == []
    assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]


def test_unique_revisions_and_one_head():
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        script = ScriptDirectory.from_config(Config(str(ROOT / "alembic.ini")))
        assert len(script.get_heads()) == 1
        assert script.get_heads() == [HEAD]
        revisions = list(script.walk_revisions())
        assert len({entry.revision for entry in revisions}) == len(revisions)


@pytest.mark.parametrize(
    "previous,columns",
    [
        ("b5c9d3e7f012", "none"),
        ("b5c9d3e7f012", "both"),
        ("c6d0e4f8a123", "alt"),
        ("c6d0e4f8a123", "feedback"),
        ("c6d0e4f8a123", "both"),
        ("d7e1f5a9b234", "alt"),
        ("d7e1f5a9b234", "feedback"),
        ("d7e1f5a9b234", "both"),
    ],
)
def test_all_legacy_collision_states_upgrade_without_data_loss(
    tmp_path, monkeypatch, previous, columns
):
    path = tmp_path / "legacy.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path}"))
    config = Config(str(ROOT / "alembic.ini"))
    command.upgrade(config, "b5c9d3e7f012")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (1,'fake@example.com','架空','learner','x')"
        )
        db.execute(
            "INSERT INTO first_exam_questions (id,grade,year,number,text,choice_1,choice_2,choice_3,choice_4,correct_choice) VALUES (1,2,2026,1,'架空','A','B','C','D',1)"
        )
        db.execute(
            "INSERT INTO first_exam_answer_logs (user_id,question_id,selected_choice,is_correct) VALUES (1,1,2,0)"
        )
        db.execute(
            "INSERT INTO questions (question_id,grade,year,number,text) VALUES (1,2,2026,1,'架空')"
        )
        db.execute(
            "INSERT INTO blanks (blank_id,question_id,label,correct_answer) VALUES (1,1,'イ','架空正答')"
        )
        db.execute(
            "INSERT INTO answer_logs (answer_log_id,user_id,blank_id,answer,is_correct,answered_at) VALUES (1,1,1,'提出した解答',1,'2026-10-29')"
        )
        db.execute(
            "INSERT INTO mock_exams (mock_exam_id,title,grade,time_limit_minutes,created_at,updated_at) VALUES (1,'架空','2',135,'2026-10-29','2026-10-29')"
        )
        db.execute(
            "INSERT INTO peer_reviews (peer_review_id,answer_log_id,mock_exam_id,reviewer_user_id,is_correct,comment,reviewed_at) VALUES (1,1,1,1,1,'保持するコメント','2026-10-29')"
        )
        if columns in {"alt", "both"}:
            db.execute("ALTER TABLE first_exam_questions ADD COLUMN alt_choices VARCHAR(50)")
            db.execute("UPDATE first_exam_questions SET alt_choices='2,3' WHERE id=1")
        if columns in {"feedback", "both"}:
            db.execute("ALTER TABLE peer_reviews ADD COLUMN feedback_seen_at DATETIME")
            db.execute(
                "UPDATE peer_reviews SET feedback_seen_at='2026-10-29 10:00:00' WHERE peer_review_id=1"
            )
        if previous != "b5c9d3e7f012":
            db.execute("UPDATE alembic_version SET version_num='c6d0e4f8a123'")
        db.commit()
    if previous == "d7e1f5a9b234":
        command.upgrade(config, previous)
    with sqlite3.connect(path) as db:
        before = snapshot(db)
    command.upgrade(config, "head")
    command.check(config)
    with sqlite3.connect(path) as db:
        assert_preserved(db, before)
        assert db.execute("SELECT version_num FROM alembic_version").fetchall() == [(HEAD,)]
        assert "alt_choices" in {
            row[1] for row in db.execute("PRAGMA table_info(first_exam_questions)")
        }
        assert "feedback_seen_at" in {
            row[1] for row in db.execute("PRAGMA table_info(peer_reviews)")
        }
    command.upgrade(config, "head")
    if columns not in {"alt", "both"}:
        with sqlite3.connect(path) as db:
            completed = snapshot(db)
        command.downgrade(config, "d7e1f5a9b234")
        command.upgrade(config, "head")
        with sqlite3.connect(path) as db:
            assert_preserved(db, completed)
    if columns in {"alt", "both"}:
        # 別解を守って戻しを断るのは e8f2 なので、その手前まで戻してから試す
        command.downgrade(config, "e8f2a6b0c345")
        with pytest.raises(RuntimeError, match="別解が保存"):
            command.downgrade(config, "d7e1f5a9b234")
        with sqlite3.connect(path) as db:
            assert_preserved(db, before)
            assert db.execute("SELECT version_num FROM alembic_version").fetchall() == [
                ("e8f2a6b0c345",)
            ]
