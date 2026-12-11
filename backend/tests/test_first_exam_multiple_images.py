"""架空の画像参照と使い捨てDBだけで一次の複数画像を検証する。"""

import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from conftest import login_as
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_first_exam_soft_delete import HEADERS, PAYLOAD, URL

from app.core.config import settings
from app.db.quiz import DatabaseQuestionRepository
from app.models import FirstExamQuestion, FirstExamQuestionImage
from app.services.first_exam_mock_sources import attempt_question, fingerprint, source_record
from app.services.image_files import mark_stale, remove_unused_files


def created(database_api, paths=None):
    client, engine = database_api
    login_as(client)
    payload = {
        **PAYLOAD,
        "image_files": paths if paths is not None else ["images/a.png", "images/b.png"],
    }
    response = client.post(URL, json=payload, headers=HEADERS)
    assert response.status_code == 200, response.text
    return client, engine, response.json()


def update(client, item, **changes):
    return client.put(
        f"{URL}/{item['id']}",
        json={**PAYLOAD, "expected_updated_at": item["updated_at"], **changes},
        headers=HEADERS,
    )


def test_multiple_images_roundtrip_order_conflict_and_clear(database_api):
    client, engine, first = created(database_api)
    assert first["image_files"] == ["images/a.png", "images/b.png"]
    assert first["image_file"] == "images/a.png"
    assert client.get(f"{URL}/{first['id']}").json()["image_files"] == first["image_files"]
    response = update(client, first, image_files=list(reversed(first["image_files"])))
    assert response.status_code == 200, response.text
    reordered = response.json()
    assert reordered["image_files"] == ["images/b.png", "images/a.png"]
    assert update(client, first, image_files=[]).status_code == 409
    assert client.get(f"{URL}/{first['id']}").json()["image_files"] == reordered["image_files"]
    # 旧APIは先頭だけ変更し、2枚目以降を保持する。
    legacy = update(client, reordered, image_file="images/c.png")
    assert legacy.status_code == 200, legacy.text
    assert legacy.json()["image_files"] == ["images/c.png", "images/a.png"]
    clear = update(client, legacy.json(), image_files=[])
    assert clear.status_code == 200, clear.text
    assert clear.json()["image_files"] == [] and clear.json()["image_file"] is None
    with Session(engine) as db:
        assert db.scalars(select(FirstExamQuestionImage)).all() == []


def test_preview_learning_mock_and_second_image_endpoint(database_api, monkeypatch, tmp_path):
    from app.db import database_url

    client, engine, item = created(database_api)
    (tmp_path / "images").mkdir()
    (tmp_path / "images/a.png").write_bytes(b"fixture-a")
    (tmp_path / "images/b.png").write_bytes(b"fixture-b")
    monkeypatch.setattr(database_url, "DATA_DIR", tmp_path)
    assert (
        client.get(f"/api/mock-exams/first-questions/{item['id']}/image?index=1").content
        == b"fixture-b"
    )
    assert (
        client.get(f"/api/mock-exams/first-questions/{item['id']}/image?index=2").status_code == 404
    )
    with Session(engine) as db:
        row = db.get(FirstExamQuestion, item["id"])
        assert len(source_record(row)["images"]) == 2
        assert len(attempt_question(row)["images"]) == 2
        before = fingerprint(row)
        records = DatabaseQuestionRepository(db).find_first_exam_candidates(2, [], [], [row.id])
        assert len(records[0].images) == 2
        assert records[0].images[1][1].endswith("?index=1")
        row.image_rows[1].image_path = "images/c.png"
        assert fingerprint(row) != before


def test_soft_delete_restore_and_image_reference_protection(database_api, monkeypatch, tmp_path):
    from app.db import database_url

    client, engine, item = created(database_api)
    assert client.delete(f"{URL}/{item['id']}", headers=HEADERS).status_code == 200
    restored = client.post(f"{URL}/{item['id']}/restore", headers=HEADERS)
    assert restored.status_code == 200
    assert restored.json()["image_files"] == ["images/a.png", "images/b.png"]
    (tmp_path / "images").mkdir()
    image = tmp_path / "images/b.png"
    image.write_bytes(b"fixture")
    monkeypatch.setattr(database_url, "DATA_DIR", tmp_path)
    with Session(engine) as db:
        mark_stale(db, ["images/b.png"])
        assert remove_unused_files(db) == 0
        assert image.exists()


@pytest.mark.parametrize(
    "paths", [["../secret.png"], ["images/a.png", "images/a.png"], ["images/a.png"] * 21]
)
def test_invalid_duplicate_or_too_many_images_are_rejected(database_api, paths):
    client, _ = database_api
    login_as(client)
    assert (
        client.post(URL, json={**PAYLOAD, "image_files": paths}, headers=HEADERS).status_code == 422
    )


def test_migration_keeps_legacy_rows_and_guards_downgrade(tmp_path, monkeypatch):
    path = tmp_path / "image-migration.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path.as_posix()}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "e4f5a6b7c8d9")
    with sqlite3.connect(path) as db:
        db.execute(
            "INSERT INTO first_exam_questions (id,grade,year,number,text,choice_1,choice_2,choice_3,choice_4,correct_choice,image_file) VALUES (1,2,2026,1,'fixture','A','B','C','D',1,'legacy.png')"
        )
        original = db.execute("SELECT * FROM first_exam_questions").fetchall()
    command.upgrade(config, "head")
    command.upgrade(config, "head")
    command.check(config)
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT * FROM first_exam_questions").fetchall() == original

        assert db.execute(
            "SELECT image_path,display_order FROM first_exam_question_images"
        ).fetchall() == [("legacy.png", 0)]
        db.execute(
            "INSERT INTO first_exam_question_images (question_id,image_path,display_order) VALUES (1,'images/extra.png',1)"
        )
    with pytest.raises(RuntimeError, match="複数画像が失われ"):
        command.downgrade(config, "e4f5a6b7c8d9")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT COUNT(*) FROM first_exam_question_images").fetchone()[0] == 2
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        db.execute("DELETE FROM first_exam_question_images WHERE display_order=1")
    command.downgrade(config, "e4f5a6b7c8d9")
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT * FROM first_exam_questions").fetchall() == original


def test_failed_save_rolls_back_image_replacement_and_timestamp(database_api, monkeypatch):
    from fastapi import HTTPException

    from app.routers import first_exam_questions

    client, _, item = created(database_api)

    def failed_commit(_):
        raise HTTPException(503, "fixture failure")

    monkeypatch.setattr(first_exam_questions, "commit", failed_commit)
    assert update(client, item, image_files=["images/new.png"]).status_code == 503
    restored = client.get(f"{URL}/{item['id']}").json()
    assert restored["image_files"] == item["image_files"]
    assert restored["updated_at"] == item["updated_at"]


def test_purge_keeps_image_used_as_second_image_elsewhere(database_api, monkeypatch, tmp_path):
    from scripts import purge_deleted

    client, engine, first = created(database_api)
    response = client.post(
        URL,
        json={**PAYLOAD, "number": 2, "image_files": ["images/c.png", "images/b.png"]},
        headers=HEADERS,
    )
    assert response.status_code == 200
    (tmp_path / "images").mkdir()
    for name in ["a.png", "b.png", "c.png"]:
        (tmp_path / "images" / name).write_bytes(b"fixture")
    monkeypatch.setattr(purge_deleted, "DATA_DIR", tmp_path)
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.get(FirstExamQuestion, first["id"]).deleted_at = now - timedelta(days=366)
        db.commit()
    result = purge_deleted.purge(engine, now)
    assert result.first_exam_questions == 1
    assert not (tmp_path / "images/a.png").exists()
    assert (tmp_path / "images/b.png").exists()
    assert (tmp_path / "images/c.png").exists()
