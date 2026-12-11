"""複数年度選択および過去N年分ランダム出題のAPI検証。"""

from conftest import login_as
from sqlalchemy.orm import Session

from app.models import Blank, Choice, Field, Question


def setup_multi_year_questions(engine):
    with Session(engine) as db:
        f = Field(field_id=10, name="土工", display_order=1)
        db.add(f)
        db.flush()

        # 2020〜2024年の問題を各年度1問ずつ作成
        for year in [2020, 2021, 2022, 2023, 2024]:
            q = Question(
                question_id=100 + year,
                grade=2,
                year=year,
                number=1,
                field_id=10,
                text=f"{year}年の問題 {{イ}}",
            )
            db.add(q)
            db.flush()
            b = Blank(
                blank_id=200 + year,
                question_id=q.question_id,
                label="イ",
                correct_answer="正解",
            )
            db.add(b)
            db.flush()
            db.add(Choice(blank_id=b.blank_id, text="正解"))
            db.add(Choice(blank_id=b.blank_id, text="不正解"))
        db.commit()


def test_quiz_sessions_multi_years_filter(database_api):
    client, engine = database_api
    setup_multi_year_questions(engine)
    login_as(client, "learner")

    # 1. 2024年と2022年の2年度のみ指定
    res = client.post(
        "/api/quiz-sessions",
        json={"grade": 2, "years": [2024, 2022], "mode": "random", "count": 10},
        headers={"Origin": "http://testserver"},
    )
    assert res.status_code == 200
    questions = res.json()["questions"]
    assert len(questions) == 2
    out_years = {q["year"] for q in questions}
    assert out_years == {2024, 2022}

    # 2. 過去3年分（2024, 2023, 2022）を指定
    res3 = client.post(
        "/api/quiz-sessions",
        json={"grade": 2, "years": [2024, 2023, 2022], "mode": "random", "count": 10},
        headers={"Origin": "http://testserver"},
    )
    assert res3.status_code == 200
    questions3 = res3.json()["questions"]
    assert len(questions3) == 3
    assert {q["year"] for q in questions3} == {2024, 2023, 2022}

    # 3. 指定なし（全年度）
    res_all = client.post(
        "/api/quiz-sessions",
        json={"grade": 2, "years": [], "mode": "random", "count": 10},
        headers={"Origin": "http://testserver"},
    )
    assert res_all.status_code == 200
    questions_all = res_all.json()["questions"]
    assert len(questions_all) == 5
    assert {q["year"] for q in questions_all} == {2020, 2021, 2022, 2023, 2024}
