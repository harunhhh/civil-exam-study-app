"""個人模試の依頼を自己採点・再受験から分離する。架空SQLiteのみ。"""

import json

from conftest import feedback_counts
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish
from test_mock_exam_reviewers import switch

from app.models import AnswerLog, ExperienceAnswer, MockExamAttempt, PeerReview, Question


def finished_personal(database_api):
    client, engine, _, _ = exam_with_subquestions(database_api)
    form = client.post(
        "/api/admin/experience-formats",
        headers=HEADERS,
        json={
            "title": "個人模試の経験記述",
            "grade": "2",
            "sections": [{"label": "対策"}],
            "is_active": True,
        },
    ).json()
    response = client.post(
        "/api/admin/mock-exams",
        headers=HEADERS,
        json={
            "title": "個人用の混合模試",
            "grade": "2",
            "exam_stage": "2",
            "time_limit_minutes": 135,
            "sections": [
                {
                    "key": "main",
                    "time_limit_minutes": 135,
                    "items": [
                        {"question_id": 3, "experience_format_id": None, "sub_question_number": 1},
                        {"question_id": None, "experience_format_id": form["experience_format_id"]},
                    ],
                }
            ],
        },
    )
    assert response.status_code == 201, response.text
    exam = response.json()
    publish(client, exam)
    switch(client, "learner")
    attempt = client.post(
        f"/api/mock-exams/{exam['mock_exam_id']}/attempts",
        headers=HEADERS,
        json={"section_key": "main", "individual": True},
    ).json()
    response = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        headers=HEADERS,
        json={
            "version": attempt["version"],
            "answers": {"0": {"3": "送信時の短文記述"}, "1": {"0": "送信時の経験記述"}},
        },
    )
    assert response.status_code == 200, response.text
    return client, engine, response.json()


def request(client, attempt, **extra):
    return client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/review-request",
        headers=HEADERS,
        json={"version": attempt["version"], **extra},
    )


def test_personal_request_is_explicit_idempotent_and_snapshotted(database_api):
    client, engine, attempt = finished_personal(database_api)
    assert attempt["review_request_available"] and attempt["grading_request"] is None
    assert client.get("/api/me/written-review?kind=experience&result=pending").json()["total"] == 0
    switch(client, "admin")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 0
    switch(client, "learner")
    response = request(client, attempt)
    assert response.status_code == 200, response.text
    requested = response.json()
    assert requested["grading_request"]["requested_at"]
    exp_review = client.get("/api/me/written-review?kind=experience&result=pending").json()
    assert exp_review["total"] == 1
    assert exp_review["items"][0]["review_requested_at"] is not None
    short_review = client.get("/api/me/written-review?kind=second&result=pending").json()
    assert short_review["total"] == 2
    assert any(
        item["review_requested_at"] == requested["grading_request"]["requested_at"]
        for item in short_review["items"]
    )
    assert request(client, attempt).json()["grading_request"] == requested["grading_request"]
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 2
        assert db.scalar(select(func.count()).select_from(ExperienceAnswer)) == 2
        copies = db.get(MockExamAttempt, attempt["attempt_id"]).state["grading_request"]
        log_id, exp_id = copies["answer_log_ids"][0], copies["experience_answer_ids"][0]
    response = client.put(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/self-assessment",
        headers=HEADERS,
        json={"unit_index": 0, "blank_id": 3, "is_correct": True},
    )
    assert response.status_code == 200, response.text
    with Session(engine) as db:
        assert db.get(AnswerLog, log_id).is_correct is None
    restarted = client.post(
        f"/api/mock-exams/{attempt['mock_exam_id']}/attempts",
        headers=HEADERS,
        json={"individual": True, "retake": True},
    ).json()
    assert restarted["grading_request"] is None and restarted["finished_at"] is None
    switch(client, "admin")
    listing = client.get("/api/peer-reviews/assigned").json()
    assert listing["pending_count"] == 2
    assert {r["kind"] for r in listing["items"]} == {"short_answer", "experience"}
    assert all(r["mock_exam_title"] == "個人用の混合模試" for r in listing["items"])
    for identity in [{"answer_log_id": log_id}, {"experience_answer_id": exp_id}]:
        response = client.post(
            "/api/peer-reviews",
            headers=HEADERS,
            json={
                **identity,
                "mock_exam_id": None,
                "is_correct": True,
                "comment": "依頼への採点結果",
            },
        )
        assert response.status_code == 200, response.text
    switch(client, "learner")
    assert feedback_counts(client)["unread_count"] == 2
    with Session(engine) as db:
        assert db.get(AnswerLog, log_id).answer == "送信時の短文記述"
        assert json.loads(db.get(ExperienceAnswer, exp_id).content)["answers"] == [
            "送信時の経験記述"
        ]
        assert db.scalar(select(func.count()).select_from(PeerReview)) == 2


def test_request_rejects_wrong_owner_stale_version_and_untrusted_origin(database_api):
    client, _, attempt = finished_personal(database_api)
    assert request(client, attempt, version=attempt["version"] - 1).status_code == 409
    path = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/review-request"
    assert (
        client.post(
            path,
            headers={"Origin": "https://untrusted.invalid"},
            json={"version": attempt["version"]},
        ).status_code
        == 403
    )
    switch(client, "admin")
    assert request(client, attempt).status_code == 404
    switch(client, "learner")
    assert request(client, attempt).status_code == 200


def test_changed_problem_is_not_silently_used_for_old_request(database_api):
    client, engine, attempt = finished_personal(database_api)
    with Session(engine) as db:
        db.get(Question, 3).version += 1
        db.commit()
    assert request(client, attempt).status_code == 409
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 1
        assert db.get(MockExamAttempt, attempt["attempt_id"]).state.get("grading_request") is None
