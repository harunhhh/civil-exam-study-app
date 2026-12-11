from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import Question

HEADERS = {"Origin": "http://testserver"}


def test_wrong_review_uses_all_personal_history_and_filters(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    for answer in ["架空誤答", "架空正答"]:
        client.post(
            "/api/answers",
            json={"question_id": 1, "answers": [{"blank_id": 1, "answer": answer}]},
            headers=HEADERS,
        )

    def review(**conditions):
        return client.post(
            "/api/quiz-sessions",
            json={"grade": 2, "mode": "wrong_only", **conditions},
            headers=HEADERS,
        )

    assert [q["question_id"] for q in review().json()["questions"]] == [1]
    assert review(years=[2024]).json()["questions"] == []
    login_as(client)
    assert review().json()["questions"] == []
    login_as(client, "learner")
    with Session(engine) as db:
        db.get(Question, 1).deleted_at = datetime.now(UTC)
        db.commit()
    assert review().json()["questions"] == []
