"""選択肢画像の保存・公開・互換性を架空データだけで検証する。"""

import sqlite3
from dataclasses import asdict
from pathlib import Path
from random import Random

import pytest
from alembic import command
from alembic.config import Config
from conftest import login_as
from pydantic import SecretStr
from sqlalchemy.orm import Session
from test_first_exam_soft_delete import HEADERS, PAYLOAD, URL

from app.core.config import settings
from app.db import database_url
from app.db.quiz import DatabaseQuestionRepository
from app.models import FirstExamQuestion
from app.services.first_exam_mock_sources import attempt_question, source_record
from app.services.image_files import mark_stale, remove_unused_files
from app.services.learning_sessions import digest, fingerprints
from app.services.quiz import _to_public_question


def create(database_api, **changes):
    client, engine = database_api
    login_as(client)
    response = client.post(
        URL,
        headers=HEADERS,
        json={
            **PAYLOAD,
            "image_files": ["images/problem.png"],
            "choice_images": {"1": ["images/a.png", "images/b.png"], "4": ["images/d.png"]},
            **changes,
        },
    )
    assert response.status_code == 200, response.text
    return client, engine, response.json()


def update(client, row, **changes):
    return client.put(
        f"{URL}/{row['id']}",
        headers=HEADERS,
        json={
            **{key: value for key, value in PAYLOAD.items() if key != "image_file"},
            "expected_updated_at": row["updated_at"],
            **changes,
        },
    )


def test_roundtrip_reorder_legacy_update_conflict_clear(database_api):
    client, _, row = create(database_api)
    assert row["choice_images"] == {"1": ["images/a.png", "images/b.png"], "4": ["images/d.png"]}
    assert client.get(f"{URL}/{row['id']}").json()["choice_images"] == row["choice_images"]
    response = update(client, row, choice_images={"1": ["images/b.png", "images/a.png"]})
    assert response.status_code == 200, response.text
    changed = response.json()
    assert changed["image_files"] == ["images/problem.png"]
    assert changed["choice_images"] == {"1": ["images/b.png", "images/a.png"]}
    assert update(client, row, choice_images={}).status_code == 409
    legacy = update(client, changed, image_file="images/new-problem.png")
    assert legacy.status_code == 200, legacy.text
    assert legacy.json()["choice_images"] == changed["choice_images"]
    cleared = update(client, legacy.json(), choice_images={})
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["choice_images"] == {}
    assert cleared.json()["image_files"] == ["images/new-problem.png"]


@pytest.mark.parametrize(
    "images",
    [
        {"0": ["images/a.png"]},
        {"5": ["images/a.png"]},
        {"1": ["../secret.png"]},
        {"1": ["images/a.png"] * 2},
        {"1": [f"images/{i}.png" for i in range(21)]},
    ],
)
def test_invalid_scope_path_duplicates_and_limit(database_api, images):
    client, _ = database_api
    login_as(client)
    assert (
        client.post(URL, headers=HEADERS, json={**PAYLOAD, "choice_images": images}).status_code
        == 422
    )


def test_images_stay_with_choices_in_learning_and_mock_and_are_authenticated(
    database_api, monkeypatch, tmp_path
):
    client, engine, row = create(database_api)
    (tmp_path / "images").mkdir()
    for name in ["a.png", "b.png", "d.png"]:
        (tmp_path / "images" / name).write_bytes(name.encode())
    monkeypatch.setattr(database_url, "DATA_DIR", tmp_path)
    with Session(engine) as db:
        question = db.get(FirstExamQuestion, row["id"])
        source = source_record(question)
        mock = attempt_question(question)
        records = DatabaseQuestionRepository(db).find_first_exam_candidates(
            question.grade, [], [], [question.id]
        )
        public = _to_public_question(records[0], Random(1)).model_dump(mode="json")
    for payload in [source, mock, public]:
        blank = payload["blanks"][0]
        assert list(blank["choice_images"]) == [blank["choices"][0], blank["choices"][3]]
        assert "choice=1&index=1" in blank["choice_images"][blank["choices"][0]][1]["url"]
    url = public["blanks"][0]["choice_images"][public["blanks"][0]["choices"][0]][1]["url"]
    assert client.get(url).content == b"b.png"
    assert client.get(url.replace("choice=1", "choice=2")).status_code == 404
    client.cookies.clear()
    assert client.get(url).status_code == 401


def test_shared_choice_image_not_deleted_when_problem_image_removed(
    database_api, monkeypatch, tmp_path
):
    _, engine, _row = create(database_api)
    (tmp_path / "images").mkdir()
    image = tmp_path / "images/a.png"
    image.write_bytes(b"fixture")
    monkeypatch.setattr(database_url, "DATA_DIR", tmp_path)
    with Session(engine) as db:
        mark_stale(db, ["images/a.png"])
        assert remove_unused_files(db) == 0
    assert image.exists()


def test_no_image_fingerprint_keeps_legacy_shape(database_api):
    _, engine, row = create(database_api, choice_images={})
    with Session(engine) as db:
        record = DatabaseQuestionRepository(db).find_first_exam_candidates(
            PAYLOAD["grade"], [], [], [row["id"]]
        )[0]
        old = asdict(record)
        for blank in old["blanks"]:
            blank.pop("choice_images")
        assert fingerprints(db, [record])[str(record.id)] == digest({"question": old, "version": 1})


def test_migration_only_adds_choice_table_and_refuses_lossy_downgrade(monkeypatch, tmp_path):
    path = tmp_path / "migration.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path.as_posix()}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "f5a6b7c8d9e0")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO first_exam_questions(id,grade,year,number,text,choice_1,choice_2,choice_3,choice_4,correct_choice) VALUES(1,2,2026,1,'fixture','a','b','c','d',1)"
        )
        before = db.execute("SELECT * FROM first_exam_questions").fetchall()
    command.upgrade(config, "a6b7c8d9e0f1")
    command.upgrade(config, "head")
    command.check(config)
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT * FROM first_exam_questions").fetchall() == before
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        db.execute(
            "INSERT INTO first_exam_choice_images(question_id,choice_number,image_path,display_order) VALUES(1,2,'images/a.png',0)"
        )
    with pytest.raises(RuntimeError, match="選択肢の画像が失われ"):
        command.downgrade(config, "f5a6b7c8d9e0")
