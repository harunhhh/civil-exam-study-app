"""別解は解答を見た時点で返し、出題時や他の空欄には公開しない。"""

import pytest
from conftest import login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import AltAnswer, AnswerLog, Blank, Question

ORIGIN = {"Origin": "http://testserver"}


@pytest.mark.parametrize("answer", ["架空別解", "架空の誤答"])
def test_graded_answers_include_all_alternatives_in_registration_order(database_api, answer):
    client, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.add(AltAnswer(blank_id=2, text="架空の第二別解\n続き"))
        db.commit()
    login_as(client, "learner")
    response = client.post(
        "/api/answers",
        json={"question_id": 2, "answers": [{"blank_id": 2, "answer": answer}]},
        headers=ORIGIN,
    )
    assert response.status_code == 200, response.text
    result = response.json()["results"][0]
    assert result["alt_answers"] == ["架空別解", "架空の第二別解\n続き"]
    assert result["is_correct"] is (answer == "架空別解")


@pytest.mark.parametrize("question_type", ["short_answer", "correction"])
def test_self_assessment_reveal_includes_alternatives_without_saving_history(
    database_api, question_type
):
    client, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.get(Question, 2).question_type = question_type
        db.commit()
    login_as(client, "learner")
    response = client.post(
        "/api/answers",
        json={"question_id": 2, "answers": [{"blank_id": 2}], "reveal_only": True},
        headers=ORIGIN,
    )
    assert response.status_code == 200, response.text
    assert response.json()["results"][0]["alt_answers"] == ["架空別解"]
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 0


def test_no_alternatives_returns_empty_list_and_other_blanks_are_not_exposed(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.add(Blank(blank_id=3, question_id=1, label="ロ", correct_answer="別の正答"))
        db.flush()
        db.add(AltAnswer(blank_id=3, text="非公開の別解"))
        db.commit()
    login_as(client, "learner")
    quiz = client.post("/api/quiz-sessions", json={"grade": 2}, headers=ORIGIN)
    assert quiz.status_code == 200
    assert "alt_answers" not in quiz.text and "非公開の別解" not in quiz.text
    response = client.post(
        "/api/answers",
        json={"question_id": 1, "submitted_only": True, "answers": [{"blank_id": 1}]},
        headers=ORIGIN,
    )
    assert response.status_code == 200, response.text
    assert response.json()["results"][0]["alt_answers"] == []
    assert "非公開の別解" not in response.text
