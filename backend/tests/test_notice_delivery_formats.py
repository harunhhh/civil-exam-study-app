"""一次・経験記述も配信設定と受験IDを独立して保持する。"""

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_mock_exam_builder import setup
from test_mock_exam_flow import HEADERS
from test_mock_exam_reviewers import switch
from test_notice_reviewers import notice

from app.models import ExperienceAnswer, FirstExamQuestion


@pytest.mark.parametrize("kind", ["first", "experience"])
def test_delivery_copies_configuration(database_api, kind):
    client, engine = setup(database_api)
    if kind == "first":
        with Session(engine) as db:
            db.add(
                FirstExamQuestion(
                    id=10,
                    grade=1,
                    year=2026,
                    number=1,
                    text="一次",
                    choice_1="A",
                    choice_2="B",
                    choice_3="C",
                    choice_4="D",
                    correct_choice=1,
                )
            )
            db.commit()
    key = "morning" if kind == "first" else "main"
    response = client.post(
        "/api/admin/mock-exams",
        json={
            "title": kind,
            "grade": "1" if kind == "first" else "2",
            "exam_stage": "1" if kind == "first" else "2",
            "time_limit_minutes": 150,
            "reviewer_user_id": 1,
            "is_published": True,
            "sections": [
                {
                    "key": key,
                    "time_limit_minutes": 150,
                    "items": [
                        {"first_exam_question_id": 10}
                        if kind == "first"
                        else {"experience_format_id": 1}
                    ],
                }
            ],
        },
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    exam = response.json()
    a, b = notice(client, exam, "A"), notice(client, exam, "B")
    switch(client, "learner")
    attempts = []
    for item in [a, b]:
        delivered = item["mock_exams"][0]["delivery_exam_id"]
        response = client.post(
            f"/api/mock-exams/{delivered}/attempts", json={"section_key": key}, headers=HEADERS
        )
        assert response.status_code == 200, response.text
        attempt = response.json()
        assert len(attempt["units"]) == 1
        if kind == "experience":
            assert attempt["units"][0]["experience"]["experience_format_id"] == 1
        else:
            assert attempt["units"][0]["first_exam_question_id"] == 10
        attempts.append(attempt["attempt_id"])
        done = client.post(
            f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
            json={
                "version": attempt["version"],
                "answers": {"0": {"10": "1．A"} if kind == "first" else {"0": item["title"]}},
            },
            headers=HEADERS,
        )
        assert done.status_code == 200, done.text
    assert attempts[0] != attempts[1]
    if kind == "experience":
        with Session(engine) as db:
            rows = list(db.scalars(select(ExperienceAnswer)))
            assert len(rows) == 2 and rows[0].mock_exam_id != rows[1].mock_exam_id
