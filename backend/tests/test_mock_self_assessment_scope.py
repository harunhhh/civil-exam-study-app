"""画面では自己採点対象ではない一次4択の自動判定をAPIでも保護する。"""

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_mock_exam_builder import setup
from test_mock_exam_flow import HEADERS
from test_mock_exam_reviewers import switch

from app.models import FirstExamAnswerLog, FirstExamQuestion


@pytest.mark.parametrize("individual", [False, True])
def test_first_exam_automatic_result_cannot_be_changed_by_self_assessment(database_api, individual):
    client, engine = setup(database_api)
    with Session(engine) as db:
        db.add(
            FirstExamQuestion(
                id=10,
                grade=1,
                year=2026,
                number=1,
                text="一次の選択問題",
                choice_1="A",
                choice_2="B",
                choice_3="C",
                choice_4="D",
                correct_choice=1,
            )
        )
        db.commit()
    response = client.post(
        "/api/admin/mock-exams",
        json={
            "title": "一次の自動判定",
            "grade": "1",
            "exam_stage": "1",
            "time_limit_minutes": 150,
            "reviewer_user_id": 1,
            "is_published": True,
            "sections": [
                {
                    "key": "morning",
                    "time_limit_minutes": 150,
                    "items": [{"first_exam_question_id": 10}],
                }
            ],
        },
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    exam_id = response.json()["mock_exam_id"]
    switch(client, "learner")
    response = client.post(
        f"/api/mock-exams/{exam_id}/attempts",
        json={
            "section_key": "morning",
            "individual": individual,
        },
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    attempt = response.json()
    url = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}"
    response = client.post(
        url + "/finish",
        json={
            "version": attempt["version"],
            "answers": {"0": {"10": "2．B"}},
        },
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    before = response.json()
    assert before["score_summary"]["score"] == 0
    modified = client.put(
        url + "/self-assessment",
        json={
            "unit_index": 0,
            "blank_id": 10,
            "is_correct": True,
        },
        headers=HEADERS,
    )
    assert modified.status_code == 400, modified.text
    assert client.get(url).json() == before
    with Session(engine) as db:
        assert db.scalar(select(FirstExamAnswerLog)).is_correct is False
