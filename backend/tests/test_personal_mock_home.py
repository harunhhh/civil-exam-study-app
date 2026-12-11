"""ホームの個人採点が配信分・非公開模試に混ざらないことを確認する。"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish, start
from test_mock_exam_reviewers import switch

from app.models import AnswerLog, MockExamAttempt


def test_published_only_personal_attempt_and_assigned_attempt_are_independent(database_api):
    client, engine, exam, payload = exam_with_subquestions(database_api)
    hidden = client.post(
        "/api/admin/mock-exams", json={**payload, "title": "非公開の架空模試"}, headers=HEADERS
    ).json()
    publish(client, exam, [{"examinee_user_id": 2, "reviewer_user_id": 4}])
    notice = client.post(
        "/api/admin/announcements",
        json={
            "title": "配信分",
            "content": "模試を受験してください",
            "target_audience": "learners",
            "mock_exam_id": exam["mock_exam_id"],
        },
        headers=HEADERS,
    )
    assert notice.status_code == 201, notice.text
    delivery_id = notice.json()["mock_exams"][0]["delivery_exam_id"]
    switch(client, "learner")
    listing = client.get("/api/mock-exams?individual=true").json()["items"]
    assert [row["mock_exam_id"] for row in listing] == [exam["mock_exam_id"]]
    assert listing[0]["grading_mode"] == "individual"
    from datetime import datetime

    assert datetime.fromisoformat(listing[0]["created_at"]).utcoffset() is not None
    delivered = client.get("/api/mock-exams?assigned_only=true").json()["items"][0]
    assert delivered["source_mock_exam_id"] == exam["mock_exam_id"]
    assert delivered["mock_exam_id"] == delivery_id
    assigned = start(client, delivered)
    assert assigned["grading_mode"] == "peer"
    saved = client.put(
        f"/api/me/mock-exam-attempts/{assigned['attempt_id']}",
        json={"version": assigned["version"], "answers": {"0": {"3": "配信分の途中の回答"}}},
        headers=HEADERS,
    )
    assert saved.status_code == 200
    response = client.post(
        f"/api/mock-exams/{exam['mock_exam_id']}/attempts",
        json={"section_key": "main", "individual": True},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    personal = response.json()
    assert personal["attempt_id"] != assigned["attempt_id"]
    assert personal["grading_mode"] == "individual" and personal["review"] == []
    assert (
        client.post(
            f"/api/mock-exams/{hidden['mock_exam_id']}/attempts",
            json={"individual": True},
            headers=HEADERS,
        ).status_code
        == 404
    )
    done = client.post(
        f"/api/me/mock-exam-attempts/{personal['attempt_id']}/finish",
        json={"version": personal["version"], "answers": {"0": {"3": "個人の回答"}}},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    assert done.json()["review"][0]["results"][0]["correct_answer"]
    assert client.get("/api/announcements").json()["items"][0]["checked"] is False
    with Session(engine) as db:
        assert db.get(MockExamAttempt, assigned["attempt_id"]).answers == {
            "0": {"3": "配信分の途中の回答"}
        }
        assert db.get(MockExamAttempt, assigned["attempt_id"]).finished_at is None
        assert db.scalar(select(AnswerLog)).mock_exam_id is None
    own = client.get("/api/mock-exams?individual=true").json()["items"][0]["sections"][0]
    assigned_rows = client.get("/api/mock-exams?assigned_only=true").json()["items"]
    assert [row["mock_exam_id"] for row in assigned_rows] == [delivery_id]
    assigned_list = assigned_rows[0]["sections"][0]
    assert own["attempt_id"] == personal["attempt_id"] and own["finished"] is True
    assert (
        assigned_list["attempt_id"] == assigned["attempt_id"] and assigned_list["finished"] is False
    )
    switch(client, "admin")
    # 個人練習は採点依頼を出すまで管理者の採点待ちに含めない。
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 0
    assert client.get("/api/peer-reviews/assigned").json()["items"] == []
    results = client.get(f"/api/admin/mock-exams/{exam['mock_exam_id']}/results").json()
    assert results["completed_count"] == 1
    details = client.get(f"/api/admin/mock-exams/{exam['mock_exam_id']}/results/2").json()
    assert details["sections"][0]["purpose"] == "personal"
    switch(client, "learner")
    client.post(
        f"/api/me/mock-exam-attempts/{assigned['attempt_id']}/finish",
        json={"version": saved.json()["version"], "answers": {"0": {"3": "配信分の提出"}}},
        headers=HEADERS,
    )
    assert client.get("/api/announcements").json()["items"][0]["checked"] is True
    switch(client, "admin")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 1
    assert (
        client.get(f"/api/admin/mock-exams/{exam['mock_exam_id']}/results").json()[
            "completed_count"
        ]
        == 1
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(MockExamAttempt)) == 2


def test_personal_start_retry_keeps_time_and_follows_publication(database_api):
    client, _, exam, _ = exam_with_subquestions(database_api)
    current = publish(client, exam)
    switch(client, "learner")
    path = f"/api/mock-exams/{exam['mock_exam_id']}/attempts"
    first = client.post(path, json={"individual": True}, headers=HEADERS).json()
    second = client.post(path, json={"individual": True}, headers=HEADERS).json()
    assert (
        first["attempt_id"] == second["attempt_id"] and first["expires_at"] == second["expires_at"]
    )
    switch(client, "admin")
    changed = client.patch(
        f"/api/admin/mock-exams/{exam['mock_exam_id']}/publication",
        json={"is_published": False, "expected_updated_at": current["updated_at"]},
        headers=HEADERS,
    )
    assert changed.status_code == 200, changed.text
    switch(client, "learner")
    assert client.get("/api/mock-exams?individual=true").json()["items"] == []
    assert client.post(path, json={"individual": True}, headers=HEADERS).status_code == 404
