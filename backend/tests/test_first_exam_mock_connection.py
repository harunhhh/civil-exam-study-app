"""mainの一次専用DBを使い、模試の既存操作・採点を検証する。"""

from datetime import UTC, datetime

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_mock_exam_builder import setup
from test_mock_exam_flow import HEADERS, start
from test_mock_exam_reviewers import switch

from app.models import AnswerLog, FirstExamAnswerLog, FirstExamQuestion, MockExamAttempt


def fixture(database_api):
    client, engine = setup(database_api)
    with Session(engine) as db:
        db.add(
            FirstExamQuestion(
                id=1,
                grade=2,
                year=2026,
                period="前期",
                number=1,
                text="架空の一次問題",
                choice_1="同じ語句",
                choice_2="同じ語句",
                choice_3="C",
                choice_4="D",
                correct_choice=2,
                explanation="選択肢2です。",
            )
        )
        db.commit()
    payload = {
        "title": "一次専用DBの模試",
        "grade": "2",
        "exam_stage": "1",
        "time_limit_minutes": 130,
        "sections": [
            {"key": "main", "time_limit_minutes": 130, "items": [{"first_exam_question_id": 1}]}
        ],
        "is_published": True,
    }
    response = client.post("/api/admin/mock-exams", json=payload, headers=HEADERS)
    assert response.status_code == 201, response.text
    return client, engine, response.json(), payload


@pytest.mark.parametrize("individual", [False, True])
@pytest.mark.parametrize(
    "selected, correct", [(1, False), (2, True), (3, True), (4, False), (None, False)]
)
def test_mock_grading_matches_practice_for_primary_alternatives(
    database_api, individual, selected, correct
):
    client, engine, exam, _ = fixture(database_api)
    with Session(engine) as db:
        db.get(FirstExamQuestion, 1).alt_choices = "3"
        db.commit()
    switch(client, "learner")
    answer = {1: "1．同じ語句", 2: "2．同じ語句", 3: "3．C", 4: "4．D"}.get(selected, "")
    usual = client.post(
        "/api/answers",
        json={
            "question_id": 1,
            "exam_type": "first",
            "reveal_only": True,
            "answers": [{"blank_id": 1, "answer": answer}],
        },
        headers=HEADERS,
    )
    assert usual.status_code == 200, usual.text
    begun = client.post(
        f"/api/mock-exams/{exam['mock_exam_id']}/attempts",
        json={"section_key": "main", "individual": individual},
        headers=HEADERS,
    )
    assert begun.status_code == 200, begun.text
    attempt = begun.json()
    assert attempt["review"] == []
    url = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish"
    payload = {"version": attempt["version"], "answers": {"0": {"1": answer}}}
    response = client.post(url, json=payload, headers=HEADERS)
    assert response.status_code == 200, response.text
    result = response.json()["review"][0]["results"][0]
    assert result == usual.json()["results"][0]
    assert result["is_correct"] is correct
    assert result["alt_answers"] == ["3．C"]
    assert client.post(url, json=payload, headers=HEADERS).status_code == 200
    with Session(engine) as db:
        logs = list(db.scalars(select(FirstExamAnswerLog)))
        assert len(logs) == (0 if selected is None else 1)
        if logs:
            assert logs[0].selected_choice == selected and logs[0].is_correct is correct
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 0


def test_dedicated_sources_and_same_numeric_ids_do_not_mix_with_secondary(database_api):
    client, engine, exam, _ = fixture(database_api)
    sources = client.get("/api/admin/mock-exams/first-question-sources").json()
    source = sources["items"][0]
    assert source["first_exam_question_id"] == 1 and source["period"] == "前期"
    assert source["blanks"][0]["correct_answer"] == "2．同じ語句"
    assert exam["question_ids"] == []
    assert exam["sections"][0]["items"][0]["question_id"] is None
    switch(client, "learner")
    assert client.get("/api/admin/mock-exams/first-question-sources").status_code == 403
    attempt = start(client, exam)
    assert "correct_answer" not in str(attempt) and "first_versions" not in attempt
    assert attempt["units"][0]["first_exam_question_id"] == 1
    assert "架空の一次問題" == attempt["units"][0]["question"]["text"]
    assert (
        client.post(
            f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
            json={"version": attempt["version"], "answers": {"0": {"1": "同じ語句"}}},
            headers=HEADERS,
        ).status_code
        == 422
    )
    finished = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": {"0": {"1": "2．同じ語句"}}},
        headers=HEADERS,
    )
    assert finished.status_code == 200, finished.text
    assert finished.json()["review"][0]["results"][0]["is_correct"] is True
    assert (
        client.post(
            f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
            json={"version": attempt["version"], "answers": {}},
            headers=HEADERS,
        ).status_code
        == 200
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(FirstExamAnswerLog)) == 1
        assert db.scalar(select(FirstExamAnswerLog)).selected_choice == 2
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 0
    switch(client, "admin")
    result = client.get(f"/api/admin/mock-exams/{exam['mock_exam_id']}/results/2").json()
    assert result["sections"][0]["units"][0]["answers"][0]["is_correct"] is True


def test_changed_primary_question_still_finishes_with_current_answer_key(database_api):
    """受験中に問題を直されても終了できる（止めると、その受験は二度と終了できない）。"""
    client, engine, exam, _ = fixture(database_api)
    switch(client, "learner")
    attempt = start(client, exam)
    saved = client.put(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}",
        json={"version": attempt["version"], "answers": {"0": {"1": "2．同じ語句"}}},
        headers=HEADERS,
    ).json()
    with Session(engine) as db:
        question = db.get(FirstExamQuestion, 1)
        # 選択肢の文と正答の両方を直す。回答は開始時の並びの 2 番として採点する
        question.choice_2, question.correct_choice = "直した語句", 1
        db.commit()
    response = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": saved["version"], "answers": saved["answers"]},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    assert response.json()["review"][0]["results"][0]["is_correct"] is False
    with Session(engine) as db:
        row = db.get(MockExamAttempt, attempt["attempt_id"])
        assert row.finished_at is not None and row.answers == saved["answers"]
        log = db.scalar(select(FirstExamAnswerLog))
        assert (log.selected_choice, log.is_correct) == (2, False)


def test_deleted_primary_question_still_finishes_without_grading(database_api):
    client, engine, exam, _ = fixture(database_api)
    switch(client, "learner")
    attempt = start(client, exam)
    answers = {"0": {"1": "2．同じ語句"}}
    with Session(engine) as db:
        db.get(FirstExamQuestion, 1).deleted_at = datetime.now(UTC)
        db.commit()
    response = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": answers},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    assert response.json()["finished_at"] and response.json()["review"] == []
    with Session(engine) as db:
        assert db.get(MockExamAttempt, attempt["attempt_id"]).answers == answers
        assert db.scalar(select(func.count()).select_from(FirstExamAnswerLog)) == 0


def test_unanswered_primary_is_incorrect_and_image_paths_stay_confined(
    database_api, monkeypatch, tmp_path
):
    from app.db import database_url

    client, engine, exam, _ = fixture(database_api)
    images = tmp_path / "images"
    images.mkdir()
    (images / "fixture.png").write_bytes(b"fixture image")
    monkeypatch.setattr(database_url, "DATA_DIR", tmp_path)
    with Session(engine) as db:
        db.get(FirstExamQuestion, 1).image_file = "fixture.png"
        db.commit()
    assert client.get("/api/mock-exams/first-questions/1/image").content == b"fixture image"
    assert (
        client.get("/api/admin/mock-exams/first-question-sources").json()["items"][0]["images"][0][
            "image_path"
        ]
        == "images/fixture.png"
    )
    with Session(engine) as db:
        db.get(FirstExamQuestion, 1).image_file = "../private.png"
        db.commit()
    assert client.get("/api/mock-exams/first-questions/1/image").status_code == 404
    switch(client, "learner")
    attempt = start(client, exam)
    response = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": {}},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    assert response.json()["review"][0]["results"][0]["is_correct"] is False


def test_first_reference_rejects_wrong_stage_grade_and_subquestions(database_api):
    client, _, _, payload = fixture(database_api)
    for extra in [
        {"grade": "1"},
        {"exam_stage": "2"},
        {
            "sections": [
                {
                    "key": "main",
                    "time_limit_minutes": 130,
                    "items": [{"first_exam_question_id": 1, "sub_question_number": 1}],
                }
            ]
        },
        {
            "sections": [
                {
                    "key": "main",
                    "time_limit_minutes": 130,
                    "items": [{"first_exam_question_id": 1, "question_id": 1}],
                }
            ]
        },
    ]:
        assert (
            client.post(
                "/api/admin/mock-exams", json={**payload, **extra}, headers=HEADERS
            ).status_code
            == 422
        )
