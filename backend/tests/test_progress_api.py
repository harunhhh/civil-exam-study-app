from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import Question, User

ORIGIN = {"Origin": "http://testserver"}


def test_progress_private_saved_results_and_soft_delete(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    for answer in ["架空誤答", "架空正答"]:
        assert (
            client.post(
                "/api/answers",
                json={"question_id": 1, "answers": [{"blank_id": 1, "answer": answer}]},
                headers=ORIGIN,
            ).status_code
            == 200
        )
    result = client.get("/api/me/progress").json()
    assert (
        result["accuracy"] == 50 and result["question_count"] == 1 and result["answered_count"] == 2
    )
    assert result["fields"][0]["field"] == "架空Z"
    own = client.get("/api/me/answers?per_page=1").json()
    assert own["user_id"] == 2 and own["total"] == 2 and len(own["items"]) == 1
    assert client.get("/api/me/answers?user_id=1").json()["user_id"] == 2
    assert client.get("/api/me/answers?per_page=101").status_code == 422
    assert client.get("/api/admin/learners/2/answers").status_code == 403
    login_as(client)
    history = client.get("/api/admin/learners/2/answers?per_page=1").json()
    assert history["total"] == 2 and len(history["items"]) == 1
    assert history["items"][0]["is_correct"] and history["items"][0]["answered_at"].endswith(
        "+00:00"
    )
    assert client.get("/api/me/progress").json()["answered_count"] == 0
    assert client.get("/api/me/answers").json()["items"] == []
    with Session(engine) as db:
        db.get(Question, 1).deleted_at = datetime.now(UTC)
        db.commit()
    assert client.get("/api/admin/learners/2/answers").json()["total"] == 0
    with Session(engine) as db:
        db.get(User, 2).deleted_at = datetime.now(UTC)
        db.commit()
    assert client.get("/api/admin/learners/2/answers").status_code == 404


def test_my_history_requires_login(database_api):
    client, _ = database_api
    assert client.get("/api/me/answers").status_code == 401


def test_admin_grade_records_japan_dates_and_deleted_exclusion(database_api, monkeypatch):
    from app.models import AnswerLog
    from app.services import progress

    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            value = datetime(2026, 10, 13, 3, tzinfo=UTC)
            return value.astimezone(tz) if tz else value.replace(tzinfo=None)

    monkeypatch.setattr(progress, "datetime", FrozenDatetime)
    client, engine = database_api
    add_dummy_questions(engine)
    assert client.get("/api/admin/grades/records").status_code == 401
    login_as(client, "learner")
    assert client.get("/api/admin/grades/records").status_code == 403
    with Session(engine) as db:
        # Sep 30 00:00 JST is the first included instant; UTC dates must not shift it back.
        for uid, timestamp, right in [
            (1, datetime(2026, 9, 29, 15, tzinfo=UTC), True),
            (2, datetime(2026, 10, 12, 15, tzinfo=UTC), False),
            (2, datetime(2026, 10, 12, 16, tzinfo=UTC), True),
            (2, datetime(2026, 9, 29, 14, 59, tzinfo=UTC), True),
            (2, datetime(2026, 10, 13, 15, tzinfo=UTC), True),
        ]:
            db.add(
                AnswerLog(
                    user_id=uid, blank_id=1, answer="架空", is_correct=right, answered_at=timestamp
                )
            )
        db.commit()
    login_as(client)
    result = client.get("/api/admin/grades/records").json()
    assert result["today"] == "2026-10-13"
    assert {user["user_id"] for user in result["users"]} == {1, 2}
    assert sum(row["answered"] for row in result["records"]) == 3
    assert sum(row["correct"] for row in result["records"]) == 2
    assert {row["date"] for row in result["records"]} == {"2026-09-30", "2026-10-13"}
    assert "password" not in str(result) and "answer" not in result["records"][0]
    with Session(engine) as db:
        db.get(User, 2).deleted_at = datetime(2026, 10, 13, tzinfo=UTC)
        db.commit()
    result = client.get("/api/admin/grades/records").json()
    assert len(result["users"]) == 1 and sum(row["answered"] for row in result["records"]) == 1
    with Session(engine) as db:
        db.get(Question, 1).deleted_at = datetime(2026, 10, 13, tzinfo=UTC)
        db.commit()
    assert client.get("/api/admin/grades/records").json()["records"] == []
