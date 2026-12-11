"""採点待ち（is_correct が空）の答えは、判定が付くまで成績の集計で不正解に数えない（F34）。"""

from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import AnswerLog


def add_logs(engine):
    add_dummy_questions(engine)
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.add_all(
            AnswerLog(user_id=2, blank_id=1, answer="架空", is_correct=ok, answered_at=now)
            for ok in (True, False, None)
        )
        db.commit()


def test_pending_answers_are_left_out_of_progress_and_grades(database_api):
    client, engine = database_api
    add_logs(engine)
    login_as(client, "learner")
    progress = client.get("/api/me/progress").json()
    assert (progress["answered_count"], progress["correct_count"], progress["accuracy"]) == (
        2,
        1,
        50,
    )
    # 振り返りの履歴には、採点待ちとして残る
    history = client.get("/api/me/answers").json()
    assert history["total"] == 3
    assert [item["is_correct"] for item in history["items"]].count(None) == 1

    login_as(client)
    records = client.get("/api/admin/grades/records").json()["records"]
    assert sum(row["answered"] for row in records) == 2
    assert sum(row["correct"] for row in records) == 1
