"""管理者の集計・結果を架空DBで検証する。"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish, start
from test_mock_exam_reviewers import switch

from app.models import FirstExamQuestion, MockExamAttempt, User


def finish(client, attempt, answers):
    response = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": answers},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text


def test_only_admin_can_see_counts_and_results_and_unfinished_answers_are_hidden(database_api):
    client, _, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    base = f"/api/admin/mock-exams/{exam['mock_exam_id']}/results"
    counts = client.get("/api/admin/mock-exams/participation").json()["items"][0]
    assert counts["studying_count"] == 2 and counts["completed_count"] == 0
    switch(client, "learner")
    for path in ["/api/admin/mock-exams/participation", base, base + "/2"]:
        assert client.get(path).status_code == 403
    attempt = start(client, exam)
    response = client.put(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}",
        json={"version": attempt["version"], "answers": {"0": {"3": "提出前の秘密"}}},
        headers=HEADERS,
    )
    assert response.status_code == 200
    attempt = response.json()
    switch(client, "admin")
    unsubmitted = client.get(base + "/2").json()
    assert unsubmitted["sections"] == []
    assert (
        next(row for row in unsubmitted["attempt_statuses"] if row["purpose"] == "assigned")[
            "status"
        ]
        == "in_progress"
    )
    counts = client.get("/api/admin/mock-exams/participation").json()["items"][0]
    assert counts["started_count"] == 1 and counts["completed_count"] == 0
    switch(client, "learner")
    finish(client, attempt, {"0": {"3": "提出した回答"}})
    switch(client, "admin")
    data = client.get(base).json()
    assert data["completed_count"] == 1 and data["studying_count"] == 2
    result = client.get(base + "/2").json()
    section = result["sections"][0]
    assert datetime.fromisoformat(section["started_at"]) == datetime.fromisoformat(
        attempt["started_at"]
    )
    assert datetime.fromisoformat(section["finished_at"]) >= datetime.fromisoformat(
        section["started_at"]
    )
    answer = section["units"][0]["answers"][0]
    assert answer["answer"] == "提出した回答" and answer["is_correct"] is None
    assert answer["answer_log_id"] is not None
    assert (
        next(row for row in result["attempt_statuses"] if row["purpose"] == "assigned")["status"]
        == "completed"
    )
    from sqlalchemy import select

    from app.models import AnswerLog

    with Session(database_api[1]) as db:
        log_id = db.scalar(select(AnswerLog.answer_log_id).where(AnswerLog.user_id == 2))
    response = client.post(
        "/api/peer-reviews",
        json={
            "answer_log_id": log_id,
            "mock_exam_id": exam["mock_exam_id"],
            "is_correct": True,
            "comment": "確認しました",
        },
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    graded_result = client.get(base + "/2").json()
    graded_section = graded_result["sections"][0]
    answer = graded_section["units"][0]["answers"][0]
    assert answer["is_correct"] is True and answer["comment"] == "確認しました"
    assert graded_section["score_summary"] == {
        "total_items": 1,
        "correct_items": 1,
        "graded_items": 1,
        "score": 100,
        "max_score": 100,
        "percentage": 100.0,
        "is_all_graded": True,
    }
    graded_list = client.get(base).json()
    u2_item = next(item for item in graded_list["items"] if item["user_id"] == 2)
    u2_assigned_sec = next(s for s in u2_item["sections"] if s["purpose"] == "assigned")
    assert u2_assigned_sec["score_summary"] == graded_section["score_summary"]
    switch(client, "learner")
    learner_att = client.get(f"/api/me/mock-exam-attempts/{attempt['attempt_id']}").json()
    assert learner_att["score_summary"] == graded_section["score_summary"]
    switch(client, "admin")
    monitor = client.get("/api/admin/mock-exams/participation").json()["items"][0]
    assert len(monitor["pairs"]) >= 1
    u2_score = next(s for s in monitor["learner_scores"] if s["user_id"] == 2)
    assert u2_score["status"] == "completed" and u2_score["accuracy_rate"] == 100
    assert [sub["number"] for sub in result["sections"][0]["units"][0]["sub_questions"]] == [1]
    assert client.get(base + "/9999").status_code == 404
    assert client.get("/api/admin/mock-exams/9999/results").status_code == 404


def test_counts_exclude_admin_nonstudying_and_deleted_learners(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    finish(client, start(client, exam), {"0": {"3": "管理者の回答"}})
    assert (
        client.get("/api/admin/mock-exams/participation").json()["items"][0]["completed_count"] == 0
    )
    switch(client, "learner")
    finish(client, start(client, exam), {"0": {"3": "学習者の回答"}})
    switch(client, "admin")
    with Session(engine) as db:
        db.get(User, 4).deleted_at = datetime.now(UTC)
        db.get(User, 2).is_studying = False
        db.commit()
    counts = client.get("/api/admin/mock-exams/participation").json()["items"][0]
    assert counts["studying_count"] == 0 and counts["completed_count"] == 0
    data = client.get(f"/api/admin/mock-exams/{exam['mock_exam_id']}/results").json()
    assert {row["user_id"] for row in data["items"]} == {1, 2, 3}
    assert all(not row["is_studying"] for row in data["items"])


def test_both_parts_must_finish_and_auto_graded_results_are_visible(database_api):
    from test_mock_exam_builder import setup

    client, engine = setup(database_api)
    with Session(engine) as db:
        for number in (10, 11):
            db.add(
                FirstExamQuestion(
                    id=number,
                    grade=1,
                    year=2026,
                    number=number,
                    text=f"架空の一次問題{number}",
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
            "title": "午前と午後",
            "grade": "1",
            "exam_stage": "1",
            "time_limit_minutes": 270,
            "is_published": True,
            "reviewer_user_id": 1,
            "sections": [
                {
                    "key": key,
                    "time_limit_minutes": 150,
                    "items": [{"first_exam_question_id": number}],
                }
                for key, number in [("morning", 10), ("afternoon", 11)]
            ],
        },
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    exam_id = response.json()["mock_exam_id"]
    for key, number in [("morning", 10), ("afternoon", 11)]:
        switch(client, "learner")
        response = client.post(
            f"/api/mock-exams/{exam_id}/attempts", json={"section_key": key}, headers=HEADERS
        )
        assert response.status_code == 200, response.text
        finish(client, response.json(), {"0": {str(number): "1．A"}})
        switch(client, "admin")
        data = client.get(f"/api/admin/mock-exams/{exam_id}/results").json()
        assert data["completed_count"] == (0 if key == "morning" else 1)
    data = client.get(f"/api/admin/mock-exams/{exam_id}/results/2").json()
    assert len(data["sections"]) == 2
    assert all(part["units"][0]["answers"][0]["is_correct"] is True for part in data["sections"])


def test_expired_attempt_is_finalized_before_counting(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    with Session(engine) as db:
        db.get(MockExamAttempt, attempt["attempt_id"]).expires_at = datetime.now(UTC) - timedelta(
            minutes=1
        )
        db.commit()
    switch(client, "admin")
    counts = client.get("/api/admin/mock-exams/participation").json()["items"][0]
    assert counts["completed_count"] == 1


def test_configured_domain_allows_admin_registration_without_changing_env(
    database_api, monkeypatch
):
    from conftest import login_as

    from app.core.config import settings

    client, _ = database_api
    login_as(client)
    monkeypatch.setattr(settings, "registration_allowed_domains", [])
    payload = {
        "email": "fixture-only@example.com",
        "name": "架空の利用者",
        "role": "learner",
        "password": "dummy-password!",
    }
    assert client.post("/api/admin/users", json=payload, headers=HEADERS).status_code == 503
    monkeypatch.setattr(settings, "registration_allowed_domains", ["example.com"])
    response = client.post("/api/admin/users", json=payload, headers=HEADERS)
    assert response.status_code == 201, response.text
    assert "password" not in response.text


def test_individual_results_keep_auto_grading_and_do_not_invent_written_grades(database_api):
    client, _, exam, payload = exam_with_subquestions(database_api)
    payload["grading_mode"] = "individual"
    payload["is_published"] = True
    payload["expected_updated_at"] = exam["updated_at"]
    payload["sections"][0]["items"] += [{"question_id": 1}, {"experience_format_id": 1}]
    response = client.put(
        f"/api/admin/mock-exams/{exam['mock_exam_id']}", json=payload, headers=HEADERS
    )
    assert response.status_code == 200, response.text
    switch(client, "learner")
    attempt = start(client, exam)
    finish(client, attempt, {"0": {"3": "記述"}, "1": {"1": "架空正答"}, "2": {"0": "経験"}})
    switch(client, "admin")
    result = client.get(f"/api/admin/mock-exams/{exam['mock_exam_id']}/results/2").json()
    units = result["sections"][0]["units"]
    assert units[0]["answers"][0]["is_correct"] is None
    assert units[1]["answers"][0]["is_correct"] is True
    assert units[2]["answers"][0]["answer"] == "経験"
    assert units[2]["answers"][0]["is_correct"] is None
