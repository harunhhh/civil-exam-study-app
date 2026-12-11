"""配信前設定と記述答案の採点担当をメモリーDBで検証。"""

from datetime import UTC, datetime, timedelta

from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_announcement_learning_progress import command, practice, progress

from app.models import (
    Announcement,
    AnnouncementAnswerAssignment,
    AnnouncementReviewer,
    AnswerLog,
    Blank,
    Choice,
    PeerReview,
    Question,
    User,
)

H = {"Origin": "http://testserver"}


def seed(client, engine, *, choice=False, scheduled=False):
    with Session(engine) as db:
        db.add(
            User(
                user_id=3,
                login_id="reviewer@example.com",
                name="採点担当",
                role="learner",
                password_hash=db.get(User, 2).password_hash,
            )
        )
        db.add(
            Question(
                question_id=1,
                grade=2,
                year=2026,
                number=1,
                text="記述問題",
                question_type="short_answer",
            )
        )
        db.flush()
        db.add(Blank(blank_id=1, question_id=1, label="イ", correct_answer="答え"))
        db.flush()
        if choice:
            db.add(Choice(blank_id=1, text="答え"))
        db.commit()
    login_as(client)
    payload = {
        "title": "記述の配信",
        "content": "解いてください",
        "target_audience": "learners",
        "question_ids": [1],
        "reviewer_assignments": [{"examinee_user_id": 2, "reviewer_user_id": 3}],
    }
    if scheduled:
        payload["starts_at"] = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    return payload


def test_pair_is_saved_before_publication(database_api):
    client, engine = database_api
    payload = seed(client, engine, scheduled=True)
    response = client.post("/api/admin/announcements", json=payload, headers=H)
    assert response.status_code == 201, response.text
    notice = response.json()
    assert notice["status"] == "scheduled"
    assert notice["reviewer_assignments"] == payload["reviewer_assignments"]
    with Session(engine) as db:
        assert db.get(AnnouncementReviewer, (notice["announcement_id"], 2)).reviewer_user_id == 3
        assert db.get(Announcement, notice["announcement_id"]).published_at is None


def test_assigned_reviewer_grades_and_updates_notice_result(database_api):
    client, engine = database_api
    payload = seed(client, engine)
    response = client.post("/api/admin/announcements", json=payload, headers=H)
    assert response.status_code == 201, response.text
    notice_id = response.json()["announcement_id"]
    other = client.post(
        "/api/admin/announcements",
        json={k: v for k, v in payload.items() if k != "reviewer_assignments"},
        headers=H,
    ).json()
    login_as(client, "learner")
    assert not practice(client, other["announcement_id"])["questions"][0]["peer_review_required"]
    state = practice(client, notice_id)
    assert state["questions"][0]["peer_review_required"]
    state = command(client, state, "answer", answers={"1": "私の記述"})
    assert state["results"][0]["is_correct"] is None
    assert command(client, state, "next")["completed"]
    with Session(engine) as db:
        logs = list(db.scalars(select(AnswerLog)))
        assert len(logs) == 1 and logs[0].mock_exam_id is None
        log_id = logs[0].answer_log_id
        assert db.get(AnnouncementAnswerAssignment, log_id).reviewer_user_id == 3
    assert client.post(
        "/api/peer-reviews", json={"answer_log_id": log_id, "is_correct": True}, headers=H
    ).status_code in (400, 403)
    login_as(client, "reviewer")
    result = client.get("/api/peer-reviews/assigned?status=pending")
    assert result.status_code == 200, result.text
    assert any(row["answer_log_id"] == log_id for row in result.json()["items"])
    saved = client.post(
        "/api/peer-reviews",
        json={"answer_log_id": log_id, "is_correct": True, "comment": "採点済み"},
        headers=H,
    )
    assert saved.status_code == 200, saved.text
    login_as(client)
    assert progress(client, notice_id)["completed_count"] == 1
    assert progress(client, notice_id)["average_accuracy_rate"] == 100
    with Session(engine) as db:
        assert db.get(AnswerLog, log_id).is_correct is True
        assert db.scalar(select(PeerReview)).comment == "採点済み"


def test_choice_only_never_accepts_pairs(database_api):
    client, engine = database_api
    payload = seed(client, engine, choice=True)
    options = client.post(
        "/api/admin/announcements/reviewer-options", json={"question_ids": [1]}, headers=H
    )
    assert options.status_code == 200, options.text
    assert options.json()["available"] is False
    response = client.post("/api/admin/announcements", json=payload, headers=H)
    assert response.status_code == 422, response.text


def test_rejects_self_and_missing_reviewer(database_api):
    client, engine = database_api
    payload = seed(client, engine)
    payload["reviewer_assignments"][0]["reviewer_user_id"] = 2
    assert client.post("/api/admin/announcements", json=payload, headers=H).status_code == 422
    payload["reviewer_assignments"][0]["reviewer_user_id"] = 999
    assert client.post("/api/admin/announcements", json=payload, headers=H).status_code == 422


def test_mock_pairs_are_saved_with_reservation_without_changing_source(database_api):
    from test_mock_exam_flow import exam_with_subquestions, publish

    from app.models import MockExam, MockExamReviewer

    client, engine, source, _ = exam_with_subquestions(database_api)
    publish(client, source)
    response = client.post(
        "/api/admin/announcements",
        json={
            "title": "予約模試",
            "content": "後日配信",
            "mock_exam_ids": [source["mock_exam_id"]],
            "starts_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
            "reviewer_assignments": [{"examinee_user_id": 2, "reviewer_user_id": 4}],
        },
        headers=H,
    )
    assert response.status_code == 201, response.text
    notice_id = response.json()["announcement_id"]
    with Session(engine) as db:
        delivery = db.scalar(select(MockExam).where(MockExam.announcement_id == notice_id))
        assert db.get(AnnouncementReviewer, (notice_id, 2)) is None
        assert db.get(MockExamReviewer, (delivery.mock_exam_id, 2)).reviewer_user_id == 4
        assert db.get(MockExamReviewer, (source["mock_exam_id"], 2)) is None


def test_paused_learner_in_all_audience_still_gets_assigned_grading(database_api):
    client, engine = database_api
    payload = seed(client, engine)
    payload["target_audience"] = "all"
    with Session(engine) as db:
        db.get(User, 2).is_studying = False
        db.commit()
    response = client.post("/api/admin/announcements", json=payload, headers=H)
    assert response.status_code == 201, response.text
    login_as(client, "learner")
    state = practice(client, response.json()["announcement_id"])
    assert state["questions"][0]["peer_review_required"]
    command(client, state, "answer", answers={"1": "回答"})
    with Session(engine) as db:
        assignment = db.scalar(select(AnnouncementAnswerAssignment))
        assert (
            assignment is not None
            and assignment.run_id is None
            and assignment.reviewer_user_id == 3
        )


def test_existing_pending_assignment_changes_but_reviewed_assignment_stays(database_api):
    client, engine = database_api
    payload = seed(client, engine)
    response = client.post("/api/admin/announcements", json=payload, headers=H)
    notice_id = response.json()["announcement_id"]
    login_as(client, "learner")
    state = practice(client, notice_id)
    command(client, state, "answer", answers={"1": "回答"})
    login_as(client)
    payload["reviewer_assignments"][0]["reviewer_user_id"] = None
    response = client.put(
        f"/api/admin/announcements/{notice_id}",
        json={**payload, "version": response.json()["version"]},
        headers=H,
    )
    assert response.status_code == 200, response.text
    with Session(engine) as db:
        assignment = db.scalar(select(AnnouncementAnswerAssignment))
        assert assignment.reviewer_user_id is None
        log_id = assignment.answer_log_id
    assert (
        client.post(
            "/api/peer-reviews", json={"answer_log_id": log_id, "is_correct": True}, headers=H
        ).status_code
        == 200
    )
    payload["reviewer_assignments"][0]["reviewer_user_id"] = 3
    changed = client.put(
        f"/api/admin/announcements/{notice_id}",
        json={**payload, "version": response.json()["version"]},
        headers=H,
    )
    assert changed.status_code == 200, changed.text
    with Session(engine) as db:
        assert db.get(AnnouncementAnswerAssignment, log_id).reviewer_user_id is None


def test_new_recipient_defaults_to_admin_grading(database_api):
    client, engine = database_api
    payload = seed(client, engine)
    created = client.post("/api/admin/announcements", json=payload, headers=H)
    assert created.status_code == 201
    notice_id = created.json()["announcement_id"]
    with Session(engine) as db:
        db.add(
            User(
                user_id=4,
                login_id="late@example.com",
                name="追加の学習者",
                role="learner",
                password_hash=db.get(User, 2).password_hash,
            )
        )
        db.commit()
    added = client.post(f"/api/admin/announcements/{notice_id}/recipients", headers=H)
    assert added.status_code == 200, added.text
    login_as(client, "late")
    state = practice(client, notice_id)
    assert state["questions"][0]["peer_review_required"]
    command(client, state, "answer", answers={"1": "追加受信者の解答"})
    with Session(engine) as db:
        assignment = db.scalar(select(AnnouncementAnswerAssignment))
        assert assignment is not None and assignment.reviewer_user_id is None
