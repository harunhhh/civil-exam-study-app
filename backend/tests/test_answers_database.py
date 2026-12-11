from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import AltAnswer, AnswerLog, Blank, Explanation

ORIGIN = {"Origin": "http://testserver"}


def test_grading_normalization_latest_explanation_and_history(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.get(Blank, 2).correct_answer = "ABC 123"
        db.add(AltAnswer(blank_id=2, text="別解Ａ"))
        for body in ["架空旧解説", "架空新解説"]:
            db.add(
                Explanation(
                    blank_id=2, body=body, updated_by=1, updated_at=datetime(2026, 1, 1, tzinfo=UTC)
                )
            )
        db.commit()
    login_as(client, "learner")
    for answer in [" ＡＢＣ\u3000１２３ ", "別 解A"]:
        result = client.post(
            "/api/answers",
            json={"question_id": 2, "answers": [{"blank_id": 2, "answer": answer}]},
            headers=ORIGIN,
        )
        assert result.status_code == 200
        assert result.json()["is_correct"] is True
        assert result.json()["results"][0]["explanation"] == "架空新解説"
    with Session(engine) as db:
        logs = db.scalars(select(AnswerLog)).all()
        assert len(logs) == 2 and all(log.user_id == 2 and log.is_correct for log in logs)
        db.get(Blank, 2).correct_answer = "変更後の架空正答"
        db.commit()
        assert all(log.is_correct for log in db.scalars(select(AnswerLog)))


def test_missing_answers_choice_exact_match_and_atomic_validation(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    omitted = client.post("/api/answers", json={"question_id": 1, "answers": []}, headers=ORIGIN)
    assert omitted.json()["is_correct"] is False
    wrong = client.post(
        "/api/answers",
        json={"question_id": 1, "answers": [{"blank_id": 1, "answer": " 架空正答 "}]},
        headers=ORIGIN,
    )
    assert wrong.json()["is_correct"] is False
    invalid = client.post(
        "/api/answers",
        json={
            "question_id": 1,
            "answers": [{"blank_id": 1, "answer": "架空正答"}, {"blank_id": 2, "answer": "架空"}],
        },
        headers=ORIGIN,
    )
    assert invalid.status_code == 400
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 2
        assert db.scalar(select(AnswerLog).order_by(AnswerLog.answer_log_id)).answer == ""
    assert (
        client.post(
            "/api/answers",
            json={"question_id": 1, "answers": [{"blank_id": 1}, {"blank_id": 1}]},
            headers=ORIGIN,
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/answers",
            json={"question_id": 1, "answers": []},
            headers={"Origin": "https://invalid.example"},
        ).status_code
        == 403
    )


def test_submitted_only_does_not_grade_other_blanks(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.add(Blank(blank_id=3, question_id=1, label="ロ", correct_answer="架空第二正答"))
        db.commit()
    login_as(client, "learner")
    first = client.post(
        "/api/answers",
        json={
            "question_id": 1,
            "submitted_only": True,
            "answers": [{"blank_id": 1, "answer": "架空正答"}],
        },
        headers=ORIGIN,
    )
    assert first.status_code == 200 and first.json()["is_correct"]
    assert [row["blank_id"] for row in first.json()["results"]] == [1]
    assert "架空第二正答" not in first.text
    with Session(engine) as db:
        assert [row.blank_id for row in db.scalars(select(AnswerLog))] == [1]
    for answers in [[], [{"blank_id": 2, "answer": "架空"}]]:
        assert (
            client.post(
                "/api/answers",
                json={"question_id": 1, "submitted_only": True, "answers": answers},
                headers=ORIGIN,
            ).status_code
            == 400
        )
    second = client.post(
        "/api/answers",
        json={
            "question_id": 1,
            "submitted_only": True,
            "answers": [{"blank_id": 3, "answer": "架空第二正答"}],
        },
        headers=ORIGIN,
    )
    assert second.status_code == 200 and second.json()["is_correct"]
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 2
    legacy = client.post(
        "/api/answers",
        json={"question_id": 1, "answers": [{"blank_id": 1, "answer": "架空正答"}]},
        headers=ORIGIN,
    )
    assert len(legacy.json()["results"]) == 2 and not legacy.json()["is_correct"]
