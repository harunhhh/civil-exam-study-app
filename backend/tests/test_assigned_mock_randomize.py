"""個人用のランダム出題指定で配信受験・提出履歴をリセットさせない。"""

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish, start
from test_mock_exam_reviewers import switch

from app.models import AnswerLog, MockExamAttempt, PeerReview


@pytest.mark.parametrize("delivered", [False, True])
@pytest.mark.parametrize("finished", [False, True])
def test_randomize_cannot_reset_assigned_attempt(database_api, delivered, finished):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    if delivered:
        response = client.post(
            "/api/admin/announcements",
            json={
                "title": "配信",
                "content": "架空の試験",
                "mock_exam_id": exam["mock_exam_id"],
            },
            headers=HEADERS,
        )
        assert response.status_code == 201, response.text
        exam = {"mock_exam_id": response.json()["mock_exams"][0]["delivery_exam_id"]}
    switch(client, "learner")
    attempt = start(client, exam)
    url = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}"
    values = {"version": attempt["version"], "answers": {"0": {"3": "保持する回答"}}}
    saved = (
        client.post(url + "/finish", json=values, headers=HEADERS)
        if finished
        else client.put(url, json=values, headers=HEADERS)
    )
    assert saved.status_code == 200, saved.text
    before = saved.json()
    if finished:
        switch(client, "admin")
        with Session(engine) as db:
            log_id = db.scalar(select(AnswerLog.answer_log_id))
        reviewed = client.post(
            "/api/peer-reviews",
            json={
                "answer_log_id": log_id,
                "mock_exam_id": exam["mock_exam_id"],
                "is_correct": True,
                "comment": "保持する採点",
            },
            headers=HEADERS,
        )
        assert reviewed.status_code == 200, reviewed.text
        switch(client, "learner")
        # #502 から、ペア採点の判定は得点（score_summary）に入る。採点後の状態を比べるもとにする
        before = client.get(url).json()
        assert before["score_summary"]["graded_items"] == 1
    response = client.post(
        f"/api/mock-exams/{exam['mock_exam_id']}/attempts",
        json={
            "section_key": "main",
            "individual": False,
            "randomize": True,
            "retake": True,
        },
        headers=HEADERS,
    )
    assert response.status_code == 422, response.text
    assert client.get(url).json() == before
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(MockExamAttempt)) == 1
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == int(finished)
        if finished:
            assert db.scalar(select(PeerReview)).comment == "保持する採点"


def test_randomize_cannot_create_assigned_attempt(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    response = client.post(
        f"/api/mock-exams/{exam['mock_exam_id']}/attempts",
        json={
            "randomize": True,
        },
        headers=HEADERS,
    )
    assert response.status_code == 422
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(MockExamAttempt)) == 0
