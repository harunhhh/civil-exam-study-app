"""年度別の全件出題と学習開始・再開を、架空DBで確認する。"""

from datetime import UTC, datetime
from random import Random

import pytest
from conftest import login_as
from sqlalchemy.orm import Session

from app.models import Blank, FirstExamQuestion, Question
from app.schemas.quiz import QuizRequest
from app.services.quiz import BlankRecord, QuestionRecord, build_quiz

ORIGIN = {"Origin": "http://testserver"}
LEARNING_URL = "/api/me/learning-sessions"


def add_question(db, exam_type, *, year=2025, number=2, period="", deleted=False):
    if exam_type == "first":
        question = FirstExamQuestion(
            grade=2,
            year=year,
            number=number,
            period=period,
            text="架空の一次問題",
            choice_1="甲",
            choice_2="乙",
            choice_3="丙",
            choice_4="丁",
            correct_choice=1,
        )
    else:
        question = Question(grade=2, year=year, number=number, text="架空{{イ}}")
    if deleted:
        question.deleted_at = datetime.now(UTC)
    db.add(question)
    db.flush()
    if exam_type == "second":
        db.add(Blank(question_id=question.question_id, label="イ", correct_answer="非公開の正答"))
    return question


def post_quiz(client, exam_type, **options):
    return client.post(
        "/api/quiz-sessions",
        headers=ORIGIN,
        json={"grade": 2, "exam_type": exam_type, "mode": "year_order", **options},
    )


@pytest.mark.parametrize("exam_type", ["first", "second"])
def test_year_order_sorts_all_years_periods_numbers_and_keeps_filters(database_api, exam_type):
    client, engine = database_api
    periods = ["後期", "前期"] if exam_type == "first" else [""]
    with Session(engine) as db:
        for year in [2025, 2024]:
            for period in periods:
                for number in [4, 2, 3]:
                    add_question(db, exam_type, year=year, period=period, number=number)
        add_question(db, exam_type, year=2023)
        add_question(db, exam_type, number=5, deleted=True)
        if exam_type == "second":
            add_question(db, exam_type, number=1)  # 空欄が登録されていても経験記述は出さない。
        db.commit()
    login_as(client, "learner")
    response = post_quiz(client, exam_type, years=[2025, 2024], count=1)
    assert response.status_code == 200, response.text
    questions = response.json()["questions"]
    expected = [(y, p or None, n) for y in [2024, 2025] for p in sorted(periods) for n in [2, 3, 4]]
    actual = [(q["year"], q["period"] or None, q["number"]) for q in questions]
    assert actual == expected
    assert len({q["question_id"] for q in questions}) == len(questions)
    assert "correct_answer" not in response.text
    assert "非公開の正答" not in response.text
    assert post_quiz(client, exam_type, years=[2099]).json() == {"questions": []}
    if exam_type == "first":
        filtered = post_quiz(client, exam_type, years=[2024], period="後期").json()["questions"]
        assert [(q["year"], q["period"], q["number"]) for q in filtered] == [
            (2024, "後期", n) for n in [2, 3, 4]
        ]


@pytest.mark.parametrize("exam_type", ["first", "second"])
def test_more_than_fifty_questions_reach_quiz_and_persisted_year_learning(database_api, exam_type):
    client, engine = database_api
    with Session(engine) as db:
        for number in range(61, 1, -1):
            add_question(db, exam_type, number=number)
        db.commit()
    login_as(client, "learner")
    response = post_quiz(client, exam_type, years=[2025], count=50)
    assert response.status_code == 200, response.text
    assert [q["number"] for q in response.json()["questions"]] == list(range(2, 62))
    for count in [None, 55, 3]:
        learning = client.post(
            LEARNING_URL,
            headers=ORIGIN,
            json={"grade": 2, "mode": "year", "year": 2025, "examType": exam_type, "count": count},
        )
        assert learning.status_code == 200, learning.text
        expected = list(range(2, 62))[:count]
        assert [q["number"] for q in learning.json()["questions"]] == expected
        resumed = client.get(f"{LEARNING_URL}/latest?grade=2")
        assert resumed.status_code == 200, resumed.text
        assert resumed.json()["questions"] == learning.json()["questions"]
    # 既存の抽選モードと50件の入力上限は変更しない。
    random_response = post_quiz(client, exam_type, years=[2025], mode="random", count=50)
    assert len(random_response.json()["questions"]) == 50
    assert post_quiz(client, exam_type, mode="random", count=51).status_code == 422


@pytest.mark.parametrize("exam_type", ["first", "second"])
def test_year_learning_keeps_order_across_years_and_periods(database_api, exam_type):
    client, engine = database_api
    periods = ["後期", "前期"] if exam_type == "first" else [""]
    with Session(engine) as db:
        for year in [2025, 2024]:
            for period in periods:
                for number in [3, 2]:
                    add_question(db, exam_type, year=year, period=period, number=number)
        if exam_type == "second":
            add_question(db, exam_type, number=1)
        db.commit()
    login_as(client, "learner")
    response = client.post(
        LEARNING_URL,
        headers=ORIGIN,
        json={
            "grade": 2,
            "mode": "year",
            "years": [2025, 2024],
            "examType": exam_type,
            "count": None,
        },
    )
    assert response.status_code == 200, response.text
    assert [(q["year"], q["period"] or "", q["number"]) for q in response.json()["questions"]] == [
        (year, period, number)
        for year in [2024, 2025]
        for period in sorted(periods)
        for number in [2, 3]
    ]


def test_year_order_works_with_legacy_repository_without_sampling():
    class Repository:
        def find_candidates(self, grade, years, fields):
            records = [
                QuestionRecord(
                    id=n,
                    grade=2,
                    year=2025 if n < 30 else 2024,
                    number=n,
                    field="架空",
                    text="架空",
                    blanks=(BlankRecord(id=n, label="イ", correct_answer="秘密"),),
                )
                for n in range(65, 0, -1)
            ]
            return [*records, records[0]]

    class NoSampling(Random):
        def sample(self, *args, **kwargs):
            raise AssertionError("年度順では抽選しない")

    result = build_quiz(QuizRequest(grade=2, mode="year_order"), Repository(), NoSampling())
    assert [q.number for q in result.questions] == [*range(30, 66), *range(2, 30)]
    assert "秘密" not in result.model_dump_json()


def test_first_grade_year_order_groups_a_before_b(database_api):
    client, engine = database_api
    with Session(engine) as db:
        for period in ["B", "A"]:
            for number in [2, 1]:
                question = add_question(db, "first", period=period, number=number)
                question.grade = 1
        db.commit()
    login_as(client, "learner")
    response = post_quiz(client, "first", grade=1, years=[2025])
    assert response.status_code == 200, response.text
    assert [(q["period"], q["number"]) for q in response.json()["questions"]] == [
        ("A", 1),
        ("A", 2),
        ("B", 1),
        ("B", 2),
    ]
