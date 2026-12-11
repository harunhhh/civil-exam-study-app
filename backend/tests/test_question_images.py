"""問題の図・解答の図を何枚でも持てることを確かめる。すべて架空データ。"""

import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from conftest import create_test_question, login_as
from pydantic import SecretStr, ValidationError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_engine
from app.models import Field, Question

HEADERS = {"Origin": "http://testserver"}


def payload(**extra):
    base = {
        "grade": 2,
        "year": 2023,
        "number": 1,
        "field_id": 1,
        "text": "架空{{イ}}",
        "blanks": [{"label": "イ", "correct_answer": "架空正答"}],
    }
    return {**base, **extra}


def create(client, engine, **extra):
    with Session(engine) as db:
        if db.get(Field, 1) is None:
            db.add(Field(field_id=1, name="架空分野", display_order=1))
            db.commit()
    login_as(client)
    return create_test_question(client, payload(**extra))


def test_question_and_answer_images_are_saved_kept_and_replaced(database_api):
    client, engine = database_api
    created = create(
        client,
        engine,
        images=[
            {"label": "図1", "image_path": "images/q_1.png"},
            {"label": "表1", "image_path": "images/q_2.png"},
        ],
        blanks=[
            {
                "label": "イ",
                "correct_answer": "架空正答",
                "images": [{"label": "図1", "image_path": "images/a_1.png"}],
            }
        ],
    )
    qid = created["question_id"]
    assert [(i["label"], i["image_path"]) for i in created["images"]] == [
        ("図1", "images/q_1.png"),
        ("表1", "images/q_2.png"),
    ]
    assert created["blanks"][0]["images"][0]["image_path"] == "images/a_1.png"

    # 今の画面のように images を送らない保存では、図はそのまま残る
    kept = client.put(
        f"/api/admin/questions/{qid}",
        json=payload(
            blanks=[
                {
                    "blank_id": created["blanks"][0]["blank_id"],
                    "label": "イ",
                    "correct_answer": "架空正答",
                }
            ]
        ),
        headers=HEADERS,
    ).json()
    assert len(kept["images"]) == 2 and len(kept["blanks"][0]["images"]) == 1

    # [] を送ると問題の図を全部外す
    cleared = client.put(
        f"/api/admin/questions/{qid}", json=payload(images=[]), headers=HEADERS
    ).json()
    assert cleared["images"] == []


@pytest.mark.parametrize(
    "images",
    [
        [{"image_path": "../app.db"}],
        [{"image_path": "images/a.png"}, {"image_path": "images/a.png"}],
        [
            {"label": "図1", "image_path": "images/a.png"},
            {"label": "図1", "image_path": "images/b.png"},
        ],
    ],
)
def test_bad_images_are_rejected(database_api, images):
    client, engine = database_api
    with Session(engine) as db:
        db.add(Field(field_id=1, name="架空分野", display_order=1))
        db.commit()
    login_as(client)
    with pytest.raises(ValidationError):
        create_test_question(client, payload(images=images))


def test_quiz_and_grading_return_image_urls(database_api, tmp_path, monkeypatch):
    client, engine = database_api
    folder = tmp_path / "images"
    folder.mkdir()
    (folder / "q.png").write_bytes(b"\x89PNG question")
    (folder / "a.png").write_bytes(b"\x89PNG answer")
    monkeypatch.setattr("app.db.quiz.DATA_DIR", tmp_path)
    created = create(
        client,
        engine,
        images=[{"label": "図1", "image_path": "images/q.png"}],
        blanks=[
            {
                "label": "イ",
                "correct_answer": "架空正答",
                "images": [{"label": "図2", "image_path": "images/a.png"}],
            }
        ],
    )
    qid = created["question_id"]
    bid = created["blanks"][0]["blank_id"]
    login_as(client, "learner")
    quiz = client.post(
        "/api/quiz-sessions", json={"grade": 2, "years": [2023], "count": 1}, headers=HEADERS
    )
    question = quiz.json()["questions"][0]
    # 出題では問題の図だけを返し、解答の図は返さない
    assert [image["label"] for image in question["images"]] == ["図1"]
    assert "a.png" not in quiz.text
    assert client.get(question["images"][0]["url"]).content == b"\x89PNG question"

    graded = client.post(
        "/api/answers",
        json={"question_id": qid, "answers": [{"blank_id": bid, "answer": "架空"}]},
        headers=HEADERS,
    ).json()
    image = graded["results"][0]["images"][0]
    assert image["label"] == "図2"
    assert client.get(image["url"]).content == b"\x89PNG answer"

    # 問題を削除したら、解答の図も開けない
    with Session(engine) as db:
        db.get(Question, qid).deleted_at = datetime.now(UTC)
        db.commit()
    assert client.get(image["url"]).status_code == 404


def test_migration_moves_old_image_path(monkeypatch, tmp_path: Path):
    db_file = tmp_path / "move.db"
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    try:
        command.upgrade(config, "3c9e1b7d2a40")
        with sqlite3.connect(db_file) as conn:
            # 大分類はマイグレーションで入っている（field_id 1）
            conn.execute(
                "INSERT INTO questions (question_id, grade, year, number, field_id, text, image_path)"
                " VALUES (1, 2, 2023, 1, 1, '架空', 'images/old.png'), (2, 2, 2023, 2, 1, '架空', NULL)"
            )
        command.upgrade(config, "head")
        with sqlite3.connect(db_file) as conn:
            assert conn.execute(
                "SELECT question_id, label, image_path FROM question_images"
            ).fetchall() == [(1, None, "images/old.png")]
            columns = [row[1] for row in conn.execute("PRAGMA table_info(questions)")]
            assert "image_path" not in columns
        command.downgrade(config, "3c9e1b7d2a40")
        with sqlite3.connect(db_file) as conn:
            assert conn.execute(
                "SELECT image_path FROM questions ORDER BY question_id"
            ).fetchall() == [
                ("images/old.png",),
                (None,),
            ]
    finally:
        get_engine().dispose()
        get_engine.cache_clear()
