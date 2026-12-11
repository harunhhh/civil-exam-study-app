"""一次の解説画像は問題・選択肢画像と独立して保持する。架空DBだけを使う。"""

import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from conftest import login_as
from pydantic import SecretStr
from sqlalchemy.orm import Session
from test_first_exam_choice_images import create, update
from test_first_exam_soft_delete import HEADERS, PAYLOAD, URL

from app.core.config import settings
from app.db import database_url
from app.models import FirstExamQuestion
from app.schemas.answers import AnswerRequest, BlankAnswer
from app.services.answers import grade_first_exam_answer
from app.services.first_exam_mock_sources import attempt_question, fingerprint, source_record
from app.services.image_files import mark_stale, remove_unused_files


def test_explanation_images_roundtrip_legacy_conflict_and_clear(database_api):
    client, _, row = create(database_api, explanation_images=["images/e1.png", "images/e2.png"])
    assert row["explanation_images"] == ["images/e1.png", "images/e2.png"]
    assert (
        client.get(f"{URL}/{row['id']}").json()["explanation_images"] == row["explanation_images"]
    )
    changed = update(client, row, explanation_images=list(reversed(row["explanation_images"])))
    assert changed.status_code == 200, changed.text
    assert changed.json()["explanation_images"] == ["images/e2.png", "images/e1.png"]
    assert changed.json()["image_files"] == row["image_files"]
    assert changed.json()["choice_images"] == row["choice_images"]
    assert update(client, row, explanation_images=[]).status_code == 409
    legacy = update(client, changed.json(), explanation="text only update")
    assert legacy.status_code == 200, legacy.text
    assert legacy.json()["explanation_images"] == changed.json()["explanation_images"]
    cleared = update(client, legacy.json(), explanation_images=[])
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["explanation_images"] == []


@pytest.mark.parametrize(
    "paths", [["../bad.png"], ["images/e.png"] * 2, [f"images/{n}.png" for n in range(21)]]
)
def test_invalid_explanation_images_do_not_save(database_api, paths):
    client, _ = database_api
    login_as(client)
    assert (
        client.post(URL, headers=HEADERS, json={**PAYLOAD, "explanation_images": paths}).status_code
        == 422
    )
    assert client.get(URL).json()["total"] == 0


def test_answer_images_and_shared_file_retention(database_api, monkeypatch, tmp_path):
    client, engine, row = create(database_api, explanation_images=["images/e.png"])
    (tmp_path / "images").mkdir()
    (tmp_path / "images/e.png").write_bytes(b"explanation fixture")
    monkeypatch.setattr(database_url, "DATA_DIR", tmp_path)
    with Session(engine) as db:
        record = db.get(FirstExamQuestion, row["id"])
        assert source_record(record)["blanks"][0]["images"][0]["image_path"] == "images/e.png"
        assert "explanation_images" not in attempt_question(record)
        assert "images" not in attempt_question(record)["blanks"][0]
        before = fingerprint(record)
        result = grade_first_exam_answer(
            db,
            2,
            AnswerRequest(
                question_id=record.id,
                exam_type="first",
                answers=[BlankAnswer(blank_id=record.id, answer="1")],
            ),
            commit_result=False,
        )
        image = result.results[0].images[0]
        assert "explanation=true" in image.url
        mark_stale(db, ["images/e.png"])
        assert remove_unused_files(db) == 0
        record.explanation_image_rows.clear()
        assert fingerprint(record) != before
        db.rollback()
    assert client.get(image.url).content == b"explanation fixture"
    client.cookies.clear()
    assert client.get(image.url).status_code == 401


def test_migration_preserves_existing_rows_and_blocks_lossy_downgrade(monkeypatch, tmp_path):
    path = tmp_path / "explanation-migration.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path.as_posix()}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "a6b7c8d9e0f1")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO first_exam_questions(id,grade,year,number,text,choice_1,choice_2,choice_3,choice_4,correct_choice) VALUES(1,2,2026,1,'fixture','a','b','c','d',1)"
        )
        before = db.execute("SELECT * FROM first_exam_questions").fetchall()
    command.upgrade(config, "head")
    command.check(config)
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT * FROM first_exam_questions").fetchall() == before
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        db.execute(
            "INSERT INTO first_exam_explanation_images(question_id,image_path,display_order) VALUES(1,'images/e.png',0)"
        )
    with pytest.raises(RuntimeError, match="解説画像が失われ"):
        command.downgrade(config, "a6b7c8d9e0f1")


def test_backup_includes_all_first_exam_image_roles():
    from scripts.backup_bundle import image_paths

    with sqlite3.connect(":memory:") as db:
        for table in [
            "first_exam_question_images",
            "first_exam_choice_images",
            "first_exam_explanation_images",
        ]:
            db.execute(f"CREATE TABLE {table} (image_path TEXT)")
            db.execute(f"INSERT INTO {table} VALUES (?)", (f"images/{table}.png",))
        db.execute("CREATE TABLE first_exam_questions (image_file TEXT)")
        db.execute("INSERT INTO first_exam_questions VALUES ('legacy.png')")
        assert image_paths(db) == {
            "images/first_exam_question_images.png",
            "images/first_exam_choice_images.png",
            "images/first_exam_explanation_images.png",
            "images/legacy.png",
        }
