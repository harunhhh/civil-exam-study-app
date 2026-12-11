"""問題を直して使われなくなった画像ファイルの片付け。すべて架空データ。"""

from pathlib import Path

import pytest
from conftest import create_test_question, login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BlankImage, Field

HEADERS = {"Origin": "http://testserver"}
PNG = b"\x89PNG\r\n\x1a\n" + b"dummy"
JPEG = b"\xff\xd8\xff" + b"dummy"


@pytest.fixture
def images(tmp_path: Path, monkeypatch) -> Path:
    """data/ を一時フォルダにする（保存・配信・削除のすべて）。"""
    monkeypatch.setattr("app.db.database_url.DATA_DIR", tmp_path)
    monkeypatch.setattr("app.db.quiz.DATA_DIR", tmp_path)
    folder = tmp_path / "images"
    folder.mkdir()
    return folder


def create_question(client, engine, **extra):
    with Session(engine) as db:
        if db.get(Field, 1) is None:
            db.add(Field(field_id=1, name="架空分野", display_order=1))
            db.commit()
    login_as(client)
    payload = {
        "grade": 2,
        "year": 2023,
        "number": 1,
        "field_id": 1,
        "text": "架空{{イ}}{{ロ}}",
        "blanks": [
            {"label": "イ", "correct_answer": "架空正答"},
            {"label": "ロ", "correct_answer": "架空正答2"},
        ],
        **extra,
    }
    return create_test_question(client, payload)


def test_editing_removes_unused_files_but_keeps_shared(database_api, images: Path):
    client, engine = database_api
    for name in ("q_old.png", "a_old.png", "shared.png", "q_new.png"):
        (images / name).write_bytes(PNG)
    question = create_question(
        client,
        engine,
        images=[{"image_path": "images/q_old.png"}, {"image_path": "images/shared.png"}],
        blanks=[
            {"label": "イ", "correct_answer": "架空正答"},
            {
                "label": "ロ",
                "correct_answer": "架空正答2",
                "images": [{"image_path": "images/a_old.png"}, {"image_path": "images/shared.png"}],
            },
        ],
    )
    qid = question["question_id"]
    first = question["blanks"][0]["blank_id"]
    # 空欄ロ（図あり）を消し、問題の図を q_new と shared に置き換える
    response = client.put(
        f"/api/admin/questions/{qid}",
        json={
            "grade": 2,
            "year": 2023,
            "number": 1,
            "field_id": 1,
            "text": "架空{{イ}}",
            "images": [{"image_path": "images/q_new.png"}, {"image_path": "images/shared.png"}],
            "blanks": [{"blank_id": first, "label": "イ", "correct_answer": "架空正答"}],
        },
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    assert not (images / "q_old.png").exists()
    assert not (images / "a_old.png").exists()
    # 問題の図としてまだ使っている
    assert (images / "shared.png").exists()
    assert (images / "q_new.png").exists()
    with Session(engine) as db:
        assert db.scalars(select(BlankImage)).all() == []
