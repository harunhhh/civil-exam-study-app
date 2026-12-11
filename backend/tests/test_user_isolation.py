"""独立したCookieを持つ学習者の履歴・復習・権限を確認する（架空データ）。"""

import pytest
from conftest import login_as
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import AnswerLog, User

ORIGIN = {"Origin": "http://testserver"}


def test_two_sessions_keep_history_progress_and_review_separate(database_api, test_password_hash):
    first, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.add(
            User(
                user_id=3,
                login_id="second@example.com",
                name="架空学習者B",
                role="learner",
                password_hash=test_password_hash,
            )
        )
        db.commit()
    login_as(first, "learner")
    with TestClient(first.app) as second:
        assert (
            second.post(
                "/api/auth/login",
                json={"email": "second@example.com", "password": "dummy-password!"},
                headers=ORIGIN,
            ).status_code
            == 200
        )
        assert first.get("/api/auth/me").json()["id"] == 2
        assert second.get("/api/auth/me").json()["id"] == 3
        assert (
            first.post(
                "/api/answers",
                json={"question_id": 1, "answers": [{"blank_id": 1, "answer": "架空Aの誤答"}]},
                headers=ORIGIN,
            ).status_code
            == 200
        )
        assert (
            second.post(
                "/api/answers",
                json={"question_id": 2, "answers": [{"blank_id": 2, "answer": "架空記入"}]},
                headers=ORIGIN,
            ).status_code
            == 200
        )
        for api, uid, answer, other in ((first, 2, "架空Aの誤答", 3), (second, 3, "架空記入", 2)):
            history = api.get(f"/api/me/answers?user_id={other}").json()
            assert history["user_id"] == uid
            assert history["total"] == 1
            assert [row["answer"] for row in history["items"]] == [answer]
            assert api.get(f"/api/admin/learners/{other}/answers").status_code == 403
        assert first.get("/api/me/progress?user_id=3").json()["correct_count"] == 0
        assert second.get("/api/me/progress?user_id=2").json()["correct_count"] == 1
        wrong = first.post(
            "/api/quiz-sessions", json={"grade": 2, "mode": "wrong_only"}, headers=ORIGIN
        )
        assert [q["question_id"] for q in wrong.json()["questions"]] == [1]
        assert (
            second.post(
                "/api/quiz-sessions", json={"grade": 2, "mode": "wrong_only"}, headers=ORIGIN
            ).json()["questions"]
            == []
        )
        attack = {
            "question_id": 1,
            "user_id": 3,
            "answers": [{"blank_id": 1, "answer": "なりすまし"}],
        }
        assert first.post("/api/answers", json=attack, headers=ORIGIN).status_code == 422
        assert (
            first.post(
                "/api/quiz-sessions",
                json={"grade": 2, "mode": "wrong_only", "user_id": 3},
                headers=ORIGIN,
            ).status_code
            == 422
        )
        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(AnswerLog)) == 2
        assert first.post("/api/auth/logout", headers=ORIGIN).status_code == 204
        assert first.get("/api/me/answers").status_code == 401
        assert second.get("/api/auth/me").json()["id"] == 3
        assert second.get("/api/me/answers").json()["total"] == 1
        login_as(first)
        assert (
            first.get("/api/admin/learners/2/answers").json()["items"][0]["answer"] == "架空Aの誤答"
        )
        assert first.get("/api/admin/learners/3/answers").json()["items"][0]["answer"] == "架空記入"


@pytest.mark.parametrize(
    "path",
    [
        "/api/admin/users",
        "/api/admin/questions",
        "/api/admin/fields",
        "/api/admin/subfields",
        "/api/admin/exam-dates",
        "/api/admin/reports",
        "/api/admin/learners/2/answers",
        "/api/admin/grades/records",
    ],
)
def test_admin_reads_require_login_and_admin_role(database_api, path):
    client, _ = database_api
    assert client.get(path).status_code == 401
    login_as(client, "learner")
    assert client.get(path).status_code == 403


@pytest.mark.parametrize(
    "method,path,payload",
    [
        (
            "POST",
            "/api/admin/users",
            {
                "email": "new@example.com",
                "name": "架空",
                "role": "learner",
                "password": "dummy-password!",
            },
        ),
        ("DELETE", "/api/admin/users/1", None),
        (
            "PUT",
            "/api/admin/questions/1",
            {
                "grade": 2,
                "year": 2025,
                "number": 1,
                "field_id": 1,
                "text": "架空{{イ}}",
                "blanks": [{"label": "イ", "correct_answer": "架空"}],
            },
        ),
        ("DELETE", "/api/admin/questions/1", None),
        ("POST", "/api/admin/fields", {"name": "架空", "display_order": 1}),
        (
            "POST",
            "/api/admin/subfields",
            {"field_id": 1, "theme": "架空", "name": "架空", "display_order": 1},
        ),
        ("POST", "/api/admin/exam-dates", {"name": "架空試験", "exam_date": "2027-01-01"}),
        ("PATCH", "/api/admin/reports/1", {"status": "resolved"}),
    ],
)
def test_admin_writes_reject_learners(database_api, method, path, payload):
    client, engine = database_api
    login_as(client, "learner")
    response = client.request(method, path, json=payload, headers=ORIGIN)
    assert response.status_code == 403
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 0
