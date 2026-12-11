"""画像だけの一次選択肢で、未選択を1番として採点・記録しない。"""

import pytest
from conftest import login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import FirstExamAnswerLog, FirstExamQuestion

ORIGIN = {"Origin": "http://testserver"}


@pytest.mark.parametrize("answer", [None, "", " ", "\t\n\u3000"])
@pytest.mark.parametrize("alternative", [None, "1,2"])
def test_unselected_image_choice_is_incorrect_without_history(database_api, answer, alternative):
    client, engine = database_api
    with Session(engine) as db:
        db.add(
            FirstExamQuestion(
                id=1,
                grade=2,
                year=2025,
                number=1,
                text="架空の画像選択問題",
                choice_1="",
                choice_2="",
                choice_3="",
                choice_4="",
                correct_choice=1,
                alt_choices=alternative,
            )
        )
        db.commit()
    login_as(client, "learner")
    response = client.post(
        "/api/answers",
        headers=ORIGIN,
        json={
            "question_id": 1,
            "exam_type": "first",
            "answers": [] if answer is None else [{"blank_id": 1, "answer": answer}],
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["is_correct"] is False
    assert response.json()["results"][0]["is_correct"] is False
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(FirstExamAnswerLog)) == 0


@pytest.mark.parametrize(
    ("answer", "choice_text", "expected", "selected"),
    [
        ("1", "", True, 1),
        ("2", "", False, 2),
        ("選択肢1", "選択肢1", True, 1),
        ("1．選択肢1", "選択肢1", True, 1),
    ],
)
def test_selected_number_and_legacy_choice_text_still_record(
    database_api,
    answer,
    choice_text,
    expected,
    selected,
):
    client, engine = database_api
    with Session(engine) as db:
        db.add(
            FirstExamQuestion(
                id=1,
                grade=2,
                year=2025,
                number=1,
                text="架空の選択問題",
                choice_1=choice_text,
                choice_2="",
                choice_3="",
                choice_4="",
                correct_choice=1,
            )
        )
        db.commit()
    login_as(client, "learner")
    response = client.post(
        "/api/answers",
        headers=ORIGIN,
        json={
            "question_id": 1,
            "exam_type": "first",
            "answers": [{"blank_id": 1, "answer": answer}],
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["is_correct"] is expected
    with Session(engine) as db:
        logs = list(db.scalars(select(FirstExamAnswerLog)))
        assert len(logs) == 1
        assert logs[0].selected_choice == selected
        assert logs[0].is_correct is expected
