from datetime import UTC, datetime

import pytest
from conftest import create_test_question, login_as
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AnswerLog, Blank, BlankImage, Explanation, Field

HEADERS = {"Origin": "http://testserver"}


def question_payload():
    return {
        "grade": 2,
        "year": 2023,
        "number": 1,
        "field_id": 1,
        "text": "架空{{イ}}",
        "blanks": [
            {"label": "イ", "correct_answer": "架空正答", "choices": ["架空正答", "架空誤答"]}
        ],
    }


def seed_field(engine):
    with Session(engine) as db:
        db.add(Field(field_id=1, name="架空分野", display_order=1))
        db.commit()


def test_question_edit_and_recreate_preserve_history_ids(database_api):
    client, engine = database_api
    seed_field(engine)
    login_as(client)
    payload = question_payload()
    created = create_test_question(client, payload)
    qid = created["question_id"]
    bid = created["blanks"][0]["blank_id"]
    with Session(engine) as db:
        db.add(
            AnswerLog(
                user_id=2,
                blank_id=bid,
                answer="架空",
                is_correct=False,
                answered_at=datetime.now(UTC),
            )
        )
        db.add(
            Explanation(blank_id=bid, body="架空解説", updated_by=1, updated_at=datetime.now(UTC))
        )
        db.commit()
    payload["blanks"][0].update(correct_answer="架空新答", choices=None)
    updated = client.put(f"/api/admin/questions/{qid}", json=payload, headers=HEADERS)
    assert updated.status_code == 200
    assert updated.json()["blanks"][0]["blank_id"] == bid
    assert client.delete(f"/api/admin/questions/{qid}", headers=HEADERS).status_code == 204
    assert client.get("/api/admin/questions").json()["total"] == 0
    assert client.get("/api/admin/questions?deleted=true").json()["total"] == 1
    recreated = create_test_question(client, payload)
    assert recreated["restored"] and recreated["question_id"] == qid
    with Session(engine) as db:
        assert db.scalar(select(AnswerLog)).blank_id == bid
        assert db.scalar(select(Explanation)).body == "架空解説"
        assert db.scalar(select(Blank)).blank_id == bid


def test_question_input_validation_history_removal_and_filters(database_api):
    client, engine = database_api
    seed_field(engine)
    login_as(client)
    payload = question_payload()
    question = create_test_question(client, payload)
    qid, bid = question["question_id"], question["blanks"][0]["blank_id"]
    assert client.get("/api/admin/questions?has_explanation=false").json()["total"] == 1
    with pytest.raises(HTTPException) as duplicate:
        create_test_question(client, payload)
    assert duplicate.value.status_code == 400
    with Session(engine) as db:
        db.add(Explanation(blank_id=bid, body="架空", updated_by=1, updated_at=datetime.now(UTC)))
        db.commit()
    assert client.get("/api/admin/questions?has_explanation=true").json()["total"] == 1
    payload.update(text="架空{{ロ}}", blanks=[{"label": "ロ", "correct_answer": "架空"}])
    assert (
        client.put(f"/api/admin/questions/{qid}", json=payload, headers=HEADERS).status_code == 400
    )
    payload["images"] = [{"image_path": "../app.db"}]
    assert (
        client.put(f"/api/admin/questions/{qid}", json=payload, headers=HEADERS).status_code == 422
    )
    login_as(client, "learner")
    assert client.get(f"/api/admin/questions/{qid}").status_code == 403


def test_image_only_explanation_counts_as_registered(database_api):
    """解説が図だけの空欄も「解説あり」。別解の図だけでは解説ありにしない。"""
    client, engine = database_api
    seed_field(engine)
    login_as(client)
    question = create_test_question(client, question_payload())
    bid = question["blanks"][0]["blank_id"]

    def total(value):
        return client.get(f"/api/admin/questions?has_explanation={value}").json()["total"]

    with Session(engine) as db:
        db.add(
            BlankImage(blank_id=bid, label="別解図", image_path="x/alt.png", purpose="alternative")
        )
        db.commit()
    assert (total("true"), total("false")) == (0, 1)
    with Session(engine) as db:
        db.add(
            BlankImage(blank_id=bid, label="解説図", image_path="x/exp.png", purpose="explanation")
        )
        db.commit()
    assert (total("true"), total("false")) == (1, 0)
