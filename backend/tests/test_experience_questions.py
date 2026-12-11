"""登録問題の選択から明示的採点依頼・Cの採点・本人確認まで。架空SQLiteのみ。"""

from datetime import UTC, datetime

from conftest import feedback_counts, login_as, own_experience_answer
from sqlalchemy.orm import Session
from test_experience_api import switch

from app.models import Blank, ExperienceAnswer, ExperienceFormat, Question, SubQuestion

ORIGIN = {"Origin": "http://testserver"}


def seed_questions(engine):
    with Session(engine) as db:
        db.add_all(
            [
                Question(
                    question_id=1,
                    grade=2,
                    year=2025,
                    number=1,
                    text="工事経験を説明してください。",
                    question_type="short_answer",
                    editor_state={"blank_formats": {"経験1": "experience"}},
                ),
                Question(
                    question_id=2,
                    grade=1,
                    year=2024,
                    number=1,
                    text="1級は対象外",
                    question_type="short_answer",
                    editor_state={"blank_formats": {"経験1": "experience"}},
                ),
                Question(
                    question_id=3,
                    grade=2,
                    year=2024,
                    number=1,
                    text="削除済み",
                    question_type="short_answer",
                    deleted_at=datetime.now(UTC),
                    editor_state={"blank_formats": {"経験1": "experience"}},
                ),
                Question(
                    question_id=4,
                    grade=2,
                    year=2023,
                    number=1,
                    text="通常の記述",
                    question_type="short_answer",
                ),
            ]
        )
        db.flush()
        db.add(
            SubQuestion(
                sub_question_id=1, question_id=1, number=1, text="課題と対策を記述してください。"
            )
        )
        db.flush()
        for i in range(1, 5):
            db.add(
                Blank(
                    blank_id=i,
                    question_id=i,
                    sub_question_id=1 if i == 1 else None,
                    label="経験1",
                    correct_answer="公開しない模範解答",
                )
            )
        db.commit()


def save(client, **changes):
    return client.post(
        "/api/me/experience-question-answers",
        headers=ORIGIN,
        json={
            "question_id": 1,
            "expected_version": 1,
            "answers": ["足場の安全対策を行った。"],
            **changes,
        },
    )


def test_selection_excludes_unavailable_questions_and_never_exposes_answers(database_api):
    client, engine = database_api
    seed_questions(engine)
    login_as(client, "learner")
    page = client.get("/api/me/experience-questions").json()
    assert page["total"] == 1 and page["items"][0]["question_id"] == 1
    detail = client.get("/api/me/experience-questions/1").json()
    assert detail["sections"][0]["hint"] == "課題と対策を記述してください。"
    assert "公開しない模範解答" not in str(detail)
    for i in (2, 3, 4, 999):
        assert client.get(f"/api/me/experience-questions/{i}").status_code == 404
    assert save(client, expected_version=999).status_code == 409
    assert save(client, answers=["a" * 5001]).status_code == 422
    assert save(client, answers=[""]).status_code == 400
    assert save(client, answers=["a", "b"]).status_code == 400


def test_explicit_request_connects_to_admin_queue_feedback_and_owner_history(database_api):
    client, engine = database_api
    seed_questions(engine)
    login_as(client, "learner")
    response = save(client)
    assert response.status_code == 201, response.text
    answer = response.json()
    answer_id = answer["experience_answer_id"]
    assert answer["review_request_mode"] == "explicit" and answer["review_requested_at"] is None
    assert answer["source_question"]["year"] == 2025
    assert client.get("/api/me/written-review?kind=experience&result=pending").json()["total"] == 0
    assert client.get("/api/me/written-review?kind=experience&year=2025").json()["total"] == 1
    switch(client, "admin")
    assert (
        client.get("/api/peer-reviews/assigned?kind=experience&status=pending").json()["total"] == 0
    )
    assert (
        client.post(
            "/api/peer-reviews",
            headers=ORIGIN,
            json={"experience_answer_id": answer_id, "mock_exam_id": None, "is_correct": True},
        ).status_code
        == 409
    )
    assert (
        client.put(
            f"/api/admin/experience-formats/{answer['experience_format_id']}",
            headers=ORIGIN,
            json={
                "title": "上書き",
                "grade": "2",
                "sections": [{"label": "変更"}],
                "is_active": True,
            },
        ).status_code
        == 400
    )
    # 解答用スナップショットは管理者の通常フォーマット一覧に混ぜない。
    assert client.get("/api/admin/experience-formats").json() == []
    switch(client, "learner")
    request_path = f"/api/me/experience-answers/{answer_id}/review-request"
    requested = client.post(
        request_path, headers=ORIGIN, json={"expected_updated_at": answer["updated_at"]}
    )
    assert requested.status_code == 200, requested.text
    assert requested.json()["review_requested_at"]
    assert (
        client.post(
            request_path, headers=ORIGIN, json={"expected_updated_at": answer["updated_at"]}
        ).json()["review_requested_at"]
        == requested.json()["review_requested_at"]
    )
    assert client.get("/api/me/written-review?kind=experience&result=pending").json()["total"] == 1
    assert (
        client.put(
            f"/api/me/experience-answers/{answer_id}",
            headers=ORIGIN,
            json={
                "experience_format_id": answer["experience_format_id"],
                "answers": ["書き換え"],
                "expected_updated_at": requested.json()["updated_at"],
            },
        ).status_code
        == 409
    )
    switch(client, "admin")
    queue = client.get("/api/peer-reviews/assigned?kind=experience&status=pending").json()
    assert queue["total"] == 1 and queue["items"][0]["experience_answer_id"] == answer_id
    assert queue["items"][0]["question_text"] == "工事経験を説明してください。"
    assert (
        client.post(
            "/api/peer-reviews",
            headers=ORIGIN,
            json={
                "experience_answer_id": answer_id,
                "mock_exam_id": None,
                "is_correct": True,
                "comment": "具体的な対策です。",
            },
        ).status_code
        == 200
    )
    switch(client, "learner")
    reviewed = own_experience_answer(client, answer_id)
    assert reviewed["peer_review"]["comment"] == "具体的な対策です。"
    assert feedback_counts(client)["unread_count"] >= 1


def test_snapshot_edit_keeps_metadata_and_stale_requests_are_rejected(database_api):
    client, engine = database_api
    seed_questions(engine)
    login_as(client, "learner")
    answer = save(client).json()
    answer_id = answer["experience_answer_id"]
    updated = client.put(
        f"/api/me/experience-answers/{answer_id}",
        headers=ORIGIN,
        json={
            "experience_format_id": answer["experience_format_id"],
            "answers": ["改善した解答"],
            "expected_updated_at": answer["updated_at"],
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["source_question"]["question_id"] == 1
    assert (
        client.post(
            f"/api/me/experience-answers/{answer_id}/review-request",
            headers=ORIGIN,
            json={"expected_updated_at": answer["updated_at"]},
        ).status_code
        == 409
    )
    with Session(engine) as db:
        question = db.get(Question, 1)
        question.text = "更新後の本文"
        question.version += 1
        db.commit()
    snapshot = own_experience_answer(client, answer_id)
    assert snapshot["document"]["introduction"] == "工事経験を説明してください。"
    switch(client, "admin")
    assert (
        client.post(
            f"/api/me/experience-answers/{answer_id}/review-request",
            headers=ORIGIN,
            json={"expected_updated_at": updated.json()["updated_at"]},
        ).status_code
        == 404
    )
    with Session(engine) as db:
        assert db.query(ExperienceAnswer).count() == 1
        assert db.query(ExperienceFormat).count() == 1
