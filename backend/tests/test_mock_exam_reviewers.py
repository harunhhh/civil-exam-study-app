"""F34：模擬試験の答えに模擬試験を記録し、答えた人ごとに管理者が決めた採点者が判定する。"""

from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_admin_answer_text import add_short_answer
from test_quiz_database import add_dummy_questions

from app.models import AnswerLog, MockExam, MockExamQuestion, User

HEADERS = {"Origin": "http://testserver"}


def setup(engine):
    """学習者 2・c（3）・d（4）。模擬試験 1 は穴埋め（問題1）と短文記述（問題3）、採点者は d。"""
    add_dummy_questions(engine)
    add_short_answer(engine)
    now = datetime.now(UTC)
    with Session(engine) as db:
        password = db.get(User, 2).password_hash
        for name in ("c", "d"):
            db.add(
                User(
                    login_id=f"{name}@example.com",
                    name=f"架空{name}",
                    role="learner",
                    password_hash=password,
                )
            )
        db.flush()  # 模擬試験の採点者（d）より先にユーザを保存する
        db.add_all(
            [
                MockExam(
                    mock_exam_id=1,
                    title="架空の模擬試験",
                    grade="2",
                    time_limit_minutes=60,
                    reviewer_user_id=4,
                    is_published=True,
                    created_at=now,
                    updated_at=now,
                ),
                MockExam(
                    mock_exam_id=2,
                    title="非公開",
                    grade="2",
                    time_limit_minutes=60,
                    is_published=False,
                    created_at=now,
                    updated_at=now,
                ),
                MockExamQuestion(mock_exam_id=1, question_id=1, order_num=1),
                MockExamQuestion(mock_exam_id=1, question_id=3, order_num=2),
                MockExamQuestion(mock_exam_id=2, question_id=3, order_num=1),
            ]
        )
        db.commit()


def switch(client, role):
    client.post("/api/auth/logout", headers=HEADERS)
    login_as(client, role)


def answer(client, question_id, blank_id, text, **extra):
    return client.post(
        "/api/answers",
        json={
            "question_id": question_id,
            "answers": [{"blank_id": blank_id, "answer": text}],
            **extra,
        },
        headers=HEADERS,
    )


def test_mock_exam_answers_are_recorded_and_short_answers_wait_for_review(database_api):
    client, engine = database_api
    setup(engine)
    login_as(client, "learner")
    short = answer(client, 3, 3, "架空の記述", mock_exam_id=1)
    assert short.status_code == 200, short.text
    assert short.json()["results"][0]["is_correct"] is None
    assert short.json()["is_correct"] is False
    filled = answer(client, 1, 1, "架空正答", mock_exam_id=1)
    assert filled.json()["results"][0]["is_correct"] is True  # 穴埋めは今までどおり自動で採点
    # 模擬試験では答えを見たり自己採点したりできない
    judged = client.post(
        "/api/answers",
        json={
            "question_id": 3,
            "mock_exam_id": 1,
            "answers": [{"blank_id": 3, "answer": "架空", "self_judged": True}],
        },
        headers=HEADERS,
    )
    assert judged.status_code == 422
    assert answer(client, 2, 2, "架空", mock_exam_id=1).status_code == 400  # 入っていない問題
    assert answer(client, 3, 3, "架空", mock_exam_id=2).status_code == 404  # 公開していない
    # ふだんの演習は今までどおり（模擬試験は空）
    assert answer(client, 1, 1, "架空誤答").status_code == 200
    with Session(engine) as db:
        logs = db.scalars(select(AnswerLog).order_by(AnswerLog.answer_log_id)).all()
        assert [(log.mock_exam_id, log.is_correct) for log in logs] == [
            (1, None),
            (1, True),
            (None, False),
        ]


def test_admin_assigns_reviewer_per_examinee(database_api):
    client, engine = database_api
    setup(engine)
    login_as(client, "learner")
    answer(client, 3, 3, "学習者2の答え", mock_exam_id=1)
    switch(client, "c")
    answer(client, 3, 3, "cの答え", mock_exam_id=1)

    switch(client, "admin")
    path = "/api/admin/mock-exams/1/reviewer-assignments"
    assert (
        client.put(
            path,
            json={"assignments": [{"examinee_user_id": 2, "reviewer_user_id": 2}]},
            headers=HEADERS,
        ).status_code
        == 422
    )
    saved = client.put(
        path,
        json={"assignments": [{"examinee_user_id": 2, "reviewer_user_id": 3}]},
        headers=HEADERS,
    )
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert body["default_reviewer"]["name"] == "架空d"
    rows = {row["user_id"]: row for row in body["examinees"]}
    assert rows[2]["reviewer"]["user_id"] == 3 and rows[2]["pending_count"] == 1
    assert rows[3]["reviewer"] is None  # 決めていない人は模擬試験の採点者（d）が採点する

    # c は学習者2の答えだけ（自分の答えは出ない）
    switch(client, "c")
    items = client.get("/api/peer-reviews/assigned").json()["items"]
    assert [item["learner_answer"] for item in items] == ["学習者2の答え"]
    log_2 = items[0]["answer_log_id"]
    # d は割り当てのない c の答えだけ
    switch(client, "d")
    items = client.get("/api/peer-reviews/assigned").json()["items"]
    assert [item["learner_answer"] for item in items] == ["cの答え"]
    review = {"answer_log_id": log_2, "mock_exam_id": 1, "is_correct": True}
    assert client.post("/api/peer-reviews", json=review, headers=HEADERS).status_code == 403

    switch(client, "c")
    assert client.post("/api/peer-reviews", json=review, headers=HEADERS).status_code == 200
    with Session(engine) as db:
        assert db.get(AnswerLog, log_2).is_correct is True

    # 割り当てを外すと、模擬試験の採点者に戻る
    switch(client, "admin")
    client.put(
        path,
        json={"assignments": [{"examinee_user_id": 2, "reviewer_user_id": None}]},
        headers=HEADERS,
    )
    switch(client, "d")
    assert len(client.get("/api/peer-reviews/assigned").json()["items"]) == 2


def test_practice_answers_are_not_sent_to_review(database_api):
    client, engine = database_api
    setup(engine)
    login_as(client, "learner")
    # ふだんの演習で模擬試験の大問に答えても、相互採点には回らない（推測しない）
    client.post(
        "/api/answers",
        json={
            "question_id": 3,
            "answers": [{"blank_id": 3, "answer": "演習", "self_judged": False}],
        },
        headers=HEADERS,
    )
    switch(client, "d")
    assert client.get("/api/peer-reviews/assigned").json()["total"] == 0
    switch(client, "learner")
    assert client.get("/api/admin/mock-exams/1/reviewer-assignments").status_code == 403
