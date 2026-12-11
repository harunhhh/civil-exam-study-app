"""小問保存、公開、終了後の採点通知を実SQLiteで確認する。"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_admin_answer_text import add_short_answer
from test_mock_exam_builder import setup
from test_mock_exam_reviewers import switch

from app.models import AnswerLog, Blank, MockExamAttempt, Question, SubQuestion

HEADERS = {"Origin": "http://testserver"}


def exam_with_subquestions(database_api):
    client, engine = setup(database_api)
    add_short_answer(engine)
    with Session(engine) as db:
        db.add_all(
            [
                SubQuestion(sub_question_id=101, question_id=3, number=1, text="記述1"),
                SubQuestion(sub_question_id=102, question_id=3, number=2, text="記述2"),
            ]
        )
        db.flush()
        db.get(Blank, 3).sub_question_id = 101
        db.add(
            Blank(
                blank_id=4, question_id=3, sub_question_id=102, label="ロ", correct_answer="記述2"
            )
        )
        db.commit()
    payload = {
        "title": "小問だけの模試",
        "grade": "2",
        "exam_stage": "2",
        "time_limit_minutes": 135,
        "sections": [
            {
                "key": "main",
                "time_limit_minutes": 135,
                "items": [
                    {"question_id": 3, "experience_format_id": None, "sub_question_number": 1}
                ],
            }
        ],
    }
    created = client.post("/api/admin/mock-exams", json=payload, headers=HEADERS)
    assert created.status_code == 201, created.text
    exam = created.json()
    assert exam["sections"][0]["items"][0]["sub_question_number"] == 1
    return client, engine, exam, payload


def publish(client, exam, assignments=None):
    path = f"/api/admin/mock-exams/{exam['mock_exam_id']}/reviewer-assignments"
    data = client.get(path).json()
    response = client.put(
        path,
        json={
            "expected_updated_at": data["updated_at"],
            "assignments": assignments or [],
            "admin_fallback": True,
            "is_published": True,
        },
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    assert response.json()["default_reviewer"]["user_id"] == 1
    return response.json()


def start(client, exam):
    response = client.post(
        f"/api/mock-exams/{exam['mock_exam_id']}/attempts",
        json={"section_key": "main"},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_subquestion_only_submission_and_reviewer_notification_after_finish(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam, [{"examinee_user_id": 2, "reviewer_user_id": 4}])
    switch(client, "learner")
    attempt = start(client, exam)
    assert len(attempt["units"]) == 1
    assert [b["blank_id"] for b in attempt["units"][0]["question"]["blanks"]] == [3]
    assert "correct_answer" not in str(attempt) and "versions" not in attempt
    assert start(client, exam)["attempt_id"] == attempt["attempt_id"]
    path = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}"
    invalid = client.put(
        path,
        json={"version": attempt["version"], "answers": {"0": {"4": "他の小問"}}},
        headers=HEADERS,
    )
    assert invalid.status_code == 422
    saved = client.put(
        path,
        json={"version": attempt["version"], "answers": {"0": {"3": "自分の記述"}}},
        headers=HEADERS,
    ).json()
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 0
    # 受験中の回答には採点者もアクセスできず、通知も出さない。
    switch(client, "admin")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 0
    assert client.get(path).status_code == 404
    switch(client, "learner")
    done = client.post(
        path + "/finish",
        json={"version": saved["version"], "answers": saved["answers"]},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    assert done.json()["finished_at"]
    assert (
        client.post(
            path + "/finish",
            json={"version": saved["version"], "answers": saved["answers"]},
            headers=HEADERS,
        ).status_code
        == 200
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 1
        assert db.scalar(select(AnswerLog)).blank_id == 3
    switch(client, "admin")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 1
    rows = client.get("/api/peer-reviews/assigned").json()["items"]
    assert rows[0]["learner_name"] and rows[0]["can_review"]
    # 採点者に指定された学習者だけに通知。氏名は公開しない。
    client.post("/api/auth/logout", headers=HEADERS)
    # 架空採点者4はこのfixtureでパスワードを持たないため、共通ハッシュを設定する。
    from app.models import User

    with Session(engine) as db:
        db.get(User, 4).password_hash = db.get(User, 2).password_hash
        db.commit()
    response = client.post(
        "/api/auth/login",
        json={"email": "reviewer@example.com", "password": "dummy-password!"},
        headers=HEADERS,
    )
    assert response.status_code == 200
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 1
    assert client.get("/api/peer-reviews/assigned").json()["items"][0]["learner_name"] is None


def test_expiry_submits_only_saved_answers_and_falls_back_to_admin(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    path = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}"
    saved = client.put(
        path,
        json={"version": attempt["version"], "answers": {"0": {"3": "期限前"}}},
        headers=HEADERS,
    ).json()
    with Session(engine) as db:
        db.get(MockExamAttempt, attempt["attempt_id"]).expires_at = datetime.now(UTC) - timedelta(
            seconds=1
        )
        db.commit()
    done = client.post(
        path + "/finish",
        json={"version": saved["version"], "answers": {"0": {"3": "期限後"}}},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    with Session(engine) as db:
        assert db.scalar(select(AnswerLog)).answer == "期限前"
    switch(client, "admin")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 1


def test_subquestion_scopes_do_not_overlap_and_publication_errors_are_explained(database_api):
    client, _, exam, payload = exam_with_subquestions(database_api)
    payload["expected_updated_at"] = exam["updated_at"]
    payload["sections"][0]["items"] += [{"question_id": 3, "sub_question_number": 2}]
    response = client.put(
        f"/api/admin/mock-exams/{exam['mock_exam_id']}", json=payload, headers=HEADERS
    )
    assert response.status_code == 200, response.text
    assert len(response.json()["sections"][0]["items"]) == 2
    assert response.json()["question_ids"] == [3]
    payload["expected_updated_at"] = response.json()["updated_at"]
    payload["sections"][0]["items"].append({"question_id": 3})
    invalid = client.put(
        f"/api/admin/mock-exams/{exam['mock_exam_id']}", json=payload, headers=HEADERS
    )
    assert invalid.status_code == 422 and "重複" in invalid.json()["detail"]
    incomplete = client.post(
        "/api/admin/mock-exams",
        json={
            "title": "未選択",
            "grade": "2",
            "exam_stage": "2",
            "time_limit_minutes": 135,
            "sections": [{"key": "main", "time_limit_minutes": 135, "items": [None]}],
        },
        headers=HEADERS,
    ).json()
    response = client.patch(
        f"/api/admin/mock-exams/{incomplete['mock_exam_id']}/publication",
        json={"is_published": True, "expected_updated_at": incomplete["updated_at"]},
        headers=HEADERS,
    )
    assert response.status_code == 422 and "問題" in response.json()["detail"]


def test_expired_attempt_is_finalized_by_notification_poll(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    with Session(engine) as db:
        db.get(MockExamAttempt, attempt["attempt_id"]).expires_at = datetime.now(UTC) - timedelta(
            seconds=1
        )
        db.commit()
    switch(client, "admin")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 1
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 1
    with Session(engine) as db:
        assert db.get(MockExamAttempt, attempt["attempt_id"]).finished_at
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 1


def test_question_saved_during_attempt_does_not_block_finish(database_api):
    """受験中に管理者が問題を保存し直しても、終了でき、採点待ちに出る。"""
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    with Session(engine) as db:
        db.get(Question, 3).version += 1  # 保存のたびに 1 増える
        db.commit()
    done = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": {"0": {"3": "自分の記述"}}},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    assert done.json()["finished_at"]
    with Session(engine) as db:
        assert db.scalar(select(AnswerLog.answer)) == "自分の記述"
    switch(client, "admin")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 1


def test_blank_removed_during_attempt_finishes_and_keeps_answers(database_api):
    """受験中に空欄がなくなった問題は採点せず、回答は受験記録に残して終了する。"""
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    with Session(engine) as db:
        db.get(Blank, 3).archived = True
        db.commit()
    answers = {"0": {"3": "自分の記述"}}
    done = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": answers},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    with Session(engine) as db:
        row = db.get(MockExamAttempt, attempt["attempt_id"])
        assert row.finished_at is not None and row.answers == answers
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 0


def test_publication_change_is_versioned_and_does_not_clear_pairs(database_api):
    client, _, exam, _ = exam_with_subquestions(database_api)
    settings = publish(client, exam, [{"examinee_user_id": 2, "reviewer_user_id": 4}])
    path = f"/api/admin/mock-exams/{exam['mock_exam_id']}/publication"
    response = client.patch(
        path,
        json={"is_published": False, "expected_updated_at": settings["updated_at"]},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    assert response.json()["is_published"] is False
    assert (
        client.patch(
            path,
            json={"is_published": True, "expected_updated_at": settings["updated_at"]},
            headers=HEADERS,
        ).status_code
        == 409
    )
    assignments = client.get(
        f"/api/admin/mock-exams/{exam['mock_exam_id']}/reviewer-assignments"
    ).json()
    assert (
        next(row for row in assignments["examinees"] if row["user_id"] == 2)["reviewer"]["user_id"]
        == 4
    )


def test_first_exam_choice_can_be_selected_and_auto_graded(database_api):
    client, engine = setup(database_api)
    from app.models import FirstExamQuestion

    with Session(engine) as db:
        db.add(
            FirstExamQuestion(
                id=10,
                grade=1,
                year=2026,
                number=1,
                text="架空の一次問題",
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
            "title": "一次の午前",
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
    exam = response.json()
    switch(client, "learner")
    attempt = client.post(
        f"/api/mock-exams/{exam['mock_exam_id']}/attempts",
        json={"section_key": "morning"},
        headers=HEADERS,
    ).json()
    assert attempt["units"][0]["question"]["question_type"] == "choice"
    assert set(attempt["units"][0]["question"]["blanks"][0]["choices"]) == {
        "1．A",
        "2．B",
        "3．C",
        "4．D",
    }
    result = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": {"0": {"10": "1．A"}}},
        headers=HEADERS,
    )
    assert result.status_code == 200, result.text
    with Session(engine) as db:
        from app.models import FirstExamAnswerLog

        assert db.scalar(select(FirstExamAnswerLog)).is_correct is True
