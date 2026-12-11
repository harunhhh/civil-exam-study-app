"""一次・二次の同じ数値IDで別試験の学習を再開・完了扱いにしない。"""

from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session
from test_first_exam_mock_connection import fixture
from test_mock_exam_flow import HEADERS
from test_mock_exam_reviewers import switch

from app.models import AnnouncementCheck
from app.services.announcements import completed_linked_questions


def test_legacy_secondary_snapshot_without_exam_type_is_preserved():
    now = datetime.now(UTC)
    notice = SimpleNamespace(created_at=now)
    session = SimpleNamespace(
        user_id=2,
        updated_at=now,
        state={
            "completed": True,
            "score": {"answered": 1},
            "questions": [{"question_id": 1, "blanks": [{"blank_id": 1}]}],
        },
    )
    assert completed_linked_questions(session, notice, [1], 2)
    assert not completed_linked_questions(session, notice, [], 2, [1])


def notices(database_api):
    client, engine, _, _ = fixture(database_api)
    ids = {}
    for stage, field in [("first", "first_exam_question_ids"), ("second", "question_ids")]:
        response = client.post(
            "/api/admin/announcements",
            headers=HEADERS,
            json={
                "title": f"{stage}の検証",
                "content": "試験区分の確認",
                field: [1],
            },
        )
        assert response.status_code == 201, response.text
        ids[stage] = response.json()["announcement_id"]
    switch(client, "learner")
    return client, engine, ids


@pytest.mark.parametrize("wanted", ["first", "second"])
def test_resume_rejects_same_id_from_the_other_exam_stage(database_api, wanted):
    client, _, ids = notices(database_api)
    other = "second" if wanted == "first" else "first"
    started = client.post(f"/api/announcements/{ids[other]}/practice", headers=HEADERS)
    assert started.status_code == 200, started.text
    assert client.get(f"/api/announcements/{ids[wanted]}/practice").status_code == 404
    correct = client.post(f"/api/announcements/{ids[wanted]}/practice", headers=HEADERS)
    assert correct.status_code == 200, correct.text
    resumed = client.get(f"/api/announcements/{ids[wanted]}/practice")
    assert resumed.status_code == 200
    assert all(question["exam_type"] == wanted for question in resumed.json()["questions"])


@pytest.mark.parametrize("completed_stage", ["first", "second"])
def test_completion_rejects_other_exam_stage_without_creating_a_check(
    database_api, completed_stage
):
    client, engine, ids = notices(database_api)
    other = "second" if completed_stage == "first" else "first"
    started = client.post(f"/api/announcements/{ids[completed_stage]}/practice", headers=HEADERS)
    assert started.status_code == 200, started.text
    state = started.json()
    while not state["completed"]:
        question = state["questions"][state["index"]]
        for action in ["answer", "next"]:
            response = client.patch(
                f"/api/me/learning-sessions/{state['session_id']}",
                headers=HEADERS,
                json={
                    "version": state["version"],
                    "operation_id": str(uuid4()),
                    "index": state["index"],
                    "action": action,
                    "answers": {
                        str(blank["blank_id"]): "検証用の回答" for blank in question["blanks"]
                    },
                },
            )
            assert response.status_code == 200, response.text
            state = response.json()
    wrong = client.post(
        f"/api/announcements/{ids[other]}/complete",
        headers=HEADERS,
        json={"session_id": state["session_id"]},
    )
    assert wrong.status_code == 409, wrong.text
    with Session(engine) as db:
        assert db.get(AnnouncementCheck, (ids[other], 2)) is None
    correct = client.post(
        f"/api/announcements/{ids[completed_stage]}/complete",
        headers=HEADERS,
        json={"session_id": state["session_id"]},
    )
    assert correct.status_code == 200 and correct.json()["checked"] is True
