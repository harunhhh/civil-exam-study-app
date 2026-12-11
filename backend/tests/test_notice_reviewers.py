"""同じ模試を別のお知らせで配信しても、旧回答・受験・採点権限を混ぜない。"""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish, start
from test_mock_exam_reviewers import switch

from app.models import Announcement, AnnouncementCheck, AnswerLog, MockExam, PeerReview, User


def test_reassignment_and_unassignment_keep_existing_review(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    item = notice(client, exam, "履歴保持")
    path = endpoint(item, exam)
    data = client.get(path).json()
    delivered = data["mock_exam_id"]
    switch(client, "learner")
    finish(client, {"mock_exam_id": delivered}, "保存済みの回答")
    switch(client, "admin")
    with Session(engine) as db:
        log_id = db.scalar(select(AnswerLog.answer_log_id))
    assert (
        client.post(
            "/api/peer-reviews",
            json={
                "answer_log_id": log_id,
                "mock_exam_id": delivered,
                "is_correct": True,
                "comment": "維持するコメント",
            },
            headers=HEADERS,
        ).status_code
        == 200
    )
    assigned = save(client, path, data, reviewer=4)
    assert assigned.status_code == 200, assigned.text
    cleared = save(client, path, assigned.json(), reviewer=None)
    assert cleared.status_code == 200, cleared.text
    examinee = next(u for u in cleared.json()["examinees"] if u["user_id"] == 2)
    assert examinee["reviewer"] is None and examinee["answer_count"] == 1
    with Session(engine) as db:
        review = db.scalar(select(PeerReview))
        assert review.comment == "維持するコメント" and review.is_correct
        assert db.get(AnswerLog, log_id).answer == "保存済みの回答"
    malicious = client.put(
        path,
        json={
            "notice_version": cleared.json()["notice_version"],
            "expected_updated_at": cleared.json()["updated_at"],
            "assignments": [],
        },
        headers={"Origin": "https://untrusted.invalid"},
    )
    assert malicious.status_code == 403


def test_new_delivery_unassigned_answers_fall_back_to_admin_not_legacy_learner(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    with Session(engine) as db:
        db.get(MockExam, exam["mock_exam_id"]).reviewer_user_id = 4
        db.commit()
    item = notice(client, exam, "未割当")
    data = client.get(endpoint(item, exam)).json()
    assert data["default_reviewer"]["user_id"] == 1
    with Session(engine) as db:
        assert db.get(MockExam, exam["mock_exam_id"]).reviewer_user_id == 4


def notice(client, exam, title):
    response = client.post(
        "/api/admin/announcements",
        json={"title": title, "content": "配信テスト", "mock_exam_ids": [exam["mock_exam_id"]]},
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    return response.json()


def endpoint(item, exam):
    return (
        f"/api/admin/announcements/{item['announcement_id']}/mock-exams/"
        f"{exam['mock_exam_id']}/reviewer-assignments"
    )


def finish(client, exam, text):
    attempt = start(client, exam)
    response = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": {"0": {"3": text}}},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    return attempt


def save(client, path, data, reviewer=1, **extra):
    return client.put(
        path,
        json={
            "notice_version": data["notice_version"],
            "expected_updated_at": data["updated_at"],
            "assignments": [{"examinee_user_id": 2, "reviewer_user_id": reviewer}],
            "is_published": True,
            "admin_fallback": True,
            **extra,
        },
        headers=HEADERS,
    )


def test_two_notices_isolate_attempts_answers_reviewers_and_completion(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam, [{"examinee_user_id": 2, "reviewer_user_id": 4}])
    switch(client, "learner")
    legacy = finish(client, exam, "元の回答")
    switch(client, "admin")
    a, b = notice(client, exam, "配信A"), notice(client, exam, "配信B")
    path_a, path_b = endpoint(a, exam), endpoint(b, exam)
    settings_a, settings_b = client.get(path_a).json(), client.get(path_b).json()
    a_id, b_id = settings_a["mock_exam_id"], settings_b["mock_exam_id"]
    assert len({a_id, b_id, exam["mock_exam_id"]}) == 3
    changed = save(client, path_b, settings_b)
    assert changed.status_code == 200, changed.text
    assert save(client, path_b, settings_b).status_code == 409
    assert (
        next(u for u in client.get(path_a).json()["examinees"] if u["user_id"] == 2)["reviewer"][
            "user_id"
        ]
        == 4
    )
    templates = client.get("/api/admin/mock-exams").json()["items"]
    assert [e["mock_exam_id"] for e in templates] == [exam["mock_exam_id"]]
    switch(client, "learner")
    assert client.get(path_a).status_code == 403
    assert start(client, exam)["attempt_id"] == legacy["attempt_id"]
    first = finish(client, {"mock_exam_id": a_id}, "Aの回答")
    with Session(engine) as db:
        assert db.get(AnnouncementCheck, (a["announcement_id"], 2)) is not None
        assert db.get(AnnouncementCheck, (b["announcement_id"], 2)) is None
    second = finish(client, {"mock_exam_id": b_id}, "Bの回答")
    assert len({legacy["attempt_id"], first["attempt_id"], second["attempt_id"]}) == 3
    with Session(engine) as db:
        logs = {row.mock_exam_id: row for row in db.scalars(select(AnswerLog))}
        assert {key: row.answer for key, row in logs.items()} == {
            exam["mock_exam_id"]: "元の回答",
            a_id: "Aの回答",
            b_id: "Bの回答",
        }
        b_log = logs[b_id].answer_log_id
        assert db.get(AnnouncementCheck, (b["announcement_id"], 2)) is not None
        db.get(User, 4).password_hash = db.get(User, 2).password_hash
        db.commit()
    client.post("/api/auth/logout", headers=HEADERS)
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "reviewer@example.com", "password": "dummy-password!"},
            headers=HEADERS,
        ).status_code
        == 200
    )
    assigned = client.get("/api/peer-reviews/assigned").json()["items"]
    assert {u["learner_answer"] for u in assigned} == {"元の回答", "Aの回答"}
    assert (
        client.post(
            "/api/peer-reviews",
            json={"answer_log_id": b_log, "mock_exam_id": b_id, "is_correct": True},
            headers=HEADERS,
        ).status_code
        == 403
    )
    switch(client, "admin")
    assert (
        client.post(
            "/api/peer-reviews",
            json={"answer_log_id": b_log, "mock_exam_id": b_id, "is_correct": True},
            headers=HEADERS,
        ).status_code
        == 200
    )


def test_notice_pair_validation_rollback_and_delivery_access(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    item = notice(client, exam, "権限")
    path = endpoint(item, exam)
    before = client.get(path).json()
    assert save(client, path, before, reviewer=999).status_code == 400
    assert client.get(path).json() == before
    assert (
        save(client, path, before, notice_version=before["notice_version"] + 1).status_code == 409
    )
    assert save(client, path, before, reviewer=2).status_code == 422
    assert (
        save(
            client, path, before, assignments=[{"examinee_user_id": 3, "reviewer_user_id": 1}]
        ).status_code
        == 400
    )
    assert save(client, path, before).status_code == 200
    delivered = before["mock_exam_id"]
    switch(client, "learner")
    attempt = start(client, {"mock_exam_id": delivered})
    with Session(engine) as db:
        row = db.get(Announcement, item["announcement_id"])
        row.starts_at = datetime.now(UTC) + timedelta(days=1)
        db.commit()
    assert (
        client.post(
            f"/api/mock-exams/{delivered}/attempts", json={"section_key": "main"}, headers=HEADERS
        ).status_code
        == 404
    )
    assert client.get(f"/api/me/mock-exam-attempts/{attempt['attempt_id']}").status_code == 200
    with Session(engine) as db:
        db.get(Announcement, item["announcement_id"]).starts_at = None
        db.get(MockExam, exam["mock_exam_id"]).is_published = False
        db.commit()
    assert (
        client.post(
            f"/api/mock-exams/{delivered}/attempts", json={"section_key": "main"}, headers=HEADERS
        ).status_code
        == 404
    )


def test_legacy_notice_initialization_preserves_source_attempt(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    old = finish(client, exam, "既存回答")
    switch(client, "admin")
    with Session(engine) as db:
        now = datetime.now(UTC)
        row = Announcement(
            title="既存のお知らせ",
            content="旧配信",
            mock_exam_id=exam["mock_exam_id"],
            created_by_user_id=1,
            created_at=now,
        )
        db.add(row)
        db.commit()
        notice_id = row.announcement_id
    path = endpoint({"announcement_id": notice_id}, exam)
    before = client.get(path).json()
    assert not before["is_notice_scoped"]
    with Session(engine) as db:
        assert len(list(db.scalars(select(MockExam)))) == 1
    assert save(client, path, before, reviewer=999).status_code == 400
    with Session(engine) as db:
        assert len(list(db.scalars(select(MockExam)))) == 1
    saved = save(client, path, before)
    assert saved.status_code == 200, saved.text
    assert saved.json()["is_notice_scoped"]
    switch(client, "learner")
    assert start(client, exam)["attempt_id"] == old["attempt_id"]
    assert (
        start(client, {"mock_exam_id": saved.json()["mock_exam_id"]})["attempt_id"]
        != old["attempt_id"]
    )


@pytest.mark.parametrize("restriction", ["future", "expired", "deleted", "paused", "unlinked"])
def test_delivery_cannot_bypass_notice_scope(database_api, restriction):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    item = notice(client, exam, restriction)
    delivered = item["mock_exams"][0]["delivery_exam_id"]
    with Session(engine) as db:
        row = db.get(Announcement, item["announcement_id"])
        now = datetime.now(UTC)
        if restriction == "future":
            row.starts_at = now + timedelta(days=1)
        elif restriction == "expired":
            row.expires_at = now - timedelta(days=1)
        elif restriction == "deleted":
            row.deleted_at = now
        elif restriction == "paused":
            row.target_audience = "learners"
            db.get(User, 2).is_studying = False
        else:
            from app.models import AnnouncementMockExam

            db.delete(db.get(AnnouncementMockExam, (row.announcement_id, exam["mock_exam_id"])))
            row.mock_exam_id = None
        db.commit()
    switch(client, "learner")
    assert (
        client.post(
            f"/api/mock-exams/{delivered}/attempts", json={"section_key": "main"}, headers=HEADERS
        ).status_code
        == 404
    )
    assert delivered not in {
        e["mock_exam_id"] for e in client.get("/api/mock-exams").json()["items"]
    }
    # 旧解答APIを使って、受験終了や配信対象の検証を迂回できない。
    assert (
        client.post(
            "/api/answers",
            json={
                "question_id": 3,
                "mock_exam_id": delivered,
                "answers": [{"blank_id": 3, "answer": "迂回答"}],
            },
            headers=HEADERS,
        ).status_code
        == 422
    )
