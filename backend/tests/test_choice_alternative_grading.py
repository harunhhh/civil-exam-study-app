"""選択式の別解と、混在する自由記述の採点を実SQLiteで確認する。"""

import pytest
from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AltAnswer, AnswerLog, Blank, Choice, Question


@pytest.mark.parametrize("kind", ["fill_in", "short_answer"])
@pytest.mark.parametrize(
    "answer, expected", [("正答", True), ("別解", True), ("誤答", False), ("", False)]
)
def test_choice_alternatives_with_free_text(database_api, kind, answer, expected):
    client, engine = database_api
    with Session(engine) as db:
        db.add(
            Question(
                question_id=1,
                grade=2,
                year=2026,
                number=1,
                text="架空{{イ}}{{ロ}}",
                question_type=kind,
            )
        )
        db.flush()
        db.add_all(
            [
                Blank(blank_id=1, question_id=1, label="イ", correct_answer="正答"),
                Blank(blank_id=2, question_id=1, label="ロ", correct_answer="自由記述の正答"),
            ]
        )
        db.flush()
        db.add_all([Choice(blank_id=1, text=text) for text in ["正答", "別解", "誤答"]])
        db.add(AltAnswer(blank_id=1, text="別解"))
        db.commit()
    login_as(client, "learner")
    free = {
        "blank_id": 2,
        "answer": "意味が同じ別表現" if kind == "short_answer" else "自由記述の正答",
    }
    choice = {"blank_id": 1, "answer": answer}
    if kind == "short_answer":
        free["self_judged"] = True
        choice["self_judged"] = False
    response = client.post(
        "/api/answers",
        json={
            "question_id": 1,
            "submitted_only": True,
            "answers": [choice, free],
        },
        headers={"Origin": "http://testserver"},
    )
    assert response.status_code == 200, response.text
    results = {row["blank_id"]: row for row in response.json()["results"]}
    assert results[1]["is_correct"] is expected
    assert results[1]["alt_answers"] == ["別解"]
    assert results[2]["is_correct"] is True
    with Session(engine) as db:
        logs = {row.blank_id: row for row in db.scalars(select(AnswerLog))}
        assert len(logs) == 2
        assert logs[1].is_correct is expected and logs[2].is_correct is True
