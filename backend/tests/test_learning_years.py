"""年度指定の開始・出題範囲・途中再開を架空DBで確認する。"""

from uuid import uuid4

import pytest
from conftest import login_as
from sqlalchemy.orm import Session

from app.models import Blank, FirstExamQuestion, LearningSession, Question

URL = "/api/me/learning-sessions"
ORIGIN = {"Origin": "http://testserver"}


@pytest.fixture
def year_api(database_api):
    client, engine = database_api
    with Session(engine) as db:
        for index, year in enumerate([2023, 2024, 2025], start=1):
            db.add(Question(question_id=index, grade=2, year=year, number=2, text="架空{{イ}}"))
            db.add(
                FirstExamQuestion(
                    id=index,
                    grade=2,
                    year=year,
                    period="後期" if year == 2024 else "前期",
                    number=1,
                    text="架空の一次問題",
                    choice_1="A",
                    choice_2="B",
                    choice_3="C",
                    choice_4="D",
                    correct_choice=1,
                )
            )
        db.flush()
        for index in range(1, 4):
            db.add(Blank(blank_id=index, question_id=index, label="イ", correct_answer="正答"))
        db.commit()
    login_as(client, "learner")
    return client


@pytest.mark.parametrize("exam_type", ["first", "second"])
@pytest.mark.parametrize("mode", ["year", "random"])
@pytest.mark.parametrize("years", [[2023], [2023, 2025]])
def test_selected_years_filter_and_survive_draft_resume(year_api, exam_type, mode, years):
    payload = {"grade": 2, "mode": mode, "years": years, "examType": exam_type, "count": None}
    if mode == "year":
        payload["year"] = years[0]
    response = year_api.post(URL, json=payload, headers=ORIGIN)
    assert response.status_code == 200, response.text
    state = response.json()
    assert {q["year"] for q in state["questions"]} == set(years)
    assert state["start"]["years"] == years
    blank_id = state["questions"][0]["blanks"][0]["blank_id"]
    response = year_api.patch(
        f"{URL}/{state['session_id']}",
        headers=ORIGIN,
        json={
            "version": state["version"],
            "operation_id": str(uuid4()),
            "index": 0,
            "action": "draft",
            "answers": {str(blank_id): "途中の解答"},
        },
    )
    assert response.status_code == 200, response.text
    assert year_api.get(f"{URL}/latest?grade=2").json() == response.json()


def test_year_array_can_start_without_legacy_scalar_and_takes_precedence(year_api):
    payload = {"grade": 2, "mode": "year", "years": [2023, 2025], "count": None}
    for extra in [{}, {"year": 2024}]:
        response = year_api.post(URL, json={**payload, **extra}, headers=ORIGIN)
        assert response.status_code == 200, response.text
        assert {q["year"] for q in response.json()["questions"]} == {2023, 2025}


def test_legacy_single_year_and_unfiltered_random_remain_supported(year_api):
    for payload, expected in [
        ({"mode": "year", "year": 2024}, {2024}),
        ({"mode": "random"}, {2023, 2024, 2025}),
        ({"mode": "random", "years": []}, {2023, 2024, 2025}),
    ]:
        response = year_api.post(URL, json={"grade": 2, "count": None, **payload}, headers=ORIGIN)
        assert response.status_code == 200, response.text
        assert {q["year"] for q in response.json()["questions"]} == expected


def test_first_period_and_year_filters_are_combined(year_api):
    response = year_api.post(
        URL,
        headers=ORIGIN,
        json={
            "grade": 2,
            "mode": "random",
            "years": [2023, 2024, 2025],
            "examType": "first",
            "period": "後期",
            "count": None,
        },
    )
    assert response.status_code == 200, response.text
    assert {q["year"] for q in response.json()["questions"]} == {2024}


def test_existing_saved_start_without_years_can_resume(year_api, database_api):
    response = year_api.post(URL, headers=ORIGIN, json={"grade": 2, "mode": "year", "year": 2024})
    assert response.status_code == 200, response.text
    state = response.json()
    _, engine = database_api
    with Session(engine) as db:
        record = db.get(LearningSession, state["session_id"])
        legacy = dict(record.state)
        legacy["start"] = {k: v for k, v in legacy["start"].items() if k != "years"}
        record.state = legacy
        db.commit()
    resumed = year_api.get(f"{URL}/latest?grade=2")
    assert resumed.status_code == 200, resumed.text
    assert resumed.json()["start"]["year"] == 2024
    assert resumed.json()["questions"] == state["questions"]


@pytest.mark.parametrize("years", [[], [2007], [2023] * 101, ["invalid"]])
def test_invalid_or_missing_year_selection_is_rejected(year_api, years):
    response = year_api.post(URL, headers=ORIGIN, json={"grade": 2, "mode": "year", "years": years})
    assert response.status_code == 422
