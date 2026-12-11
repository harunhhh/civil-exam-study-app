from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_first_exam_mock_connection import fixture
from test_mock_exam_flow import HEADERS
from test_mock_exam_reviewers import switch

from app.models import FirstExamAnswerLog, FirstExamQuestion, LearningSession


def begin(database_api):
    client, engine, _, _ = fixture(database_api)
    switch(client, "learner")
    response = client.post(
        "/api/me/learning-sessions",
        json={
            "grade": 2,
            "mode": "year",
            "year": 2026,
            "examType": "first",
            "count": None,
        },
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    return client, engine, response.json()


def test_primary_alternative_change_is_detected_before_grading_and_can_be_skipped(database_api):
    client, engine, state = begin(database_api)
    assert state["unavailable"] == []
    with Session(engine) as db:
        db.get(FirstExamQuestion, 1).alt_choices = "3"
        db.commit()
    latest = client.get("/api/me/learning-sessions/latest?grade=2")
    assert latest.status_code == 200 and latest.json()["unavailable"] == [0]
    url = f"/api/me/learning-sessions/{state['session_id']}"
    command = {
        "version": state["version"],
        "operation_id": str(uuid4()),
        "index": 0,
        "action": "answer",
        "answers": {"1": "3．C"},
    }
    assert client.patch(url, json=command, headers=HEADERS).status_code == 400
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(FirstExamAnswerLog)) == 0
    command.update(action="skip", answers={}, operation_id=str(uuid4()))
    skipped = client.patch(url, json=command, headers=HEADERS)
    assert skipped.status_code == 200, skipped.text
    assert skipped.json()["completed"] is True


def test_unchanged_legacy_learning_is_not_invalidated_by_upgrade(database_api):
    client, engine, state = begin(database_api)
    with Session(engine) as db:
        record = db.get(LearningSession, state["session_id"])
        record.fingerprints = {
            key: value
            for key, value in record.fingerprints.items()
            if not key.startswith("first_alt:")
        }
        db.commit()
    latest = client.get("/api/me/learning-sessions/latest?grade=2")
    assert latest.status_code == 200 and latest.json()["unavailable"] == []
    with Session(engine) as db:
        db.get(FirstExamQuestion, 1).text = "変更された問題文"
        db.commit()
    assert client.get("/api/me/learning-sessions/latest?grade=2").json()["unavailable"] == [0]
