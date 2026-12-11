from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy.orm import Session

from app.models import AltAnswer, Blank, Choice, Field, Question, QuestionImage


def add_dummy_questions(engine):
    with Session(engine) as db:
        db.add_all(
            [
                Field(field_id=1, name="架空Z", display_order=1),
                Field(field_id=2, name="架空A", display_order=2),
            ]
        )
        db.flush()
        db.add_all(
            [
                Question(
                    question_id=1, grade=2, year=2023, number=1, field_id=1, text="架空{{イ}}"
                ),
                Question(
                    question_id=2, grade=2, year=2024, number=1, field_id=2, text="架空{{イ}}"
                ),
            ]
        )
        db.flush()
        db.add_all(
            [
                Blank(blank_id=1, question_id=1, label="イ", correct_answer="架空正答"),
                Blank(blank_id=2, question_id=2, label="イ", correct_answer="架空記入"),
            ]
        )
        db.flush()
        db.add_all(
            [
                Choice(blank_id=1, text="架空正答"),
                Choice(blank_id=1, text="架空誤答"),
                AltAnswer(blank_id=2, text="架空別解"),
            ]
        )
        db.commit()


def test_database_quiz_filters_order_and_no_answers(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    assert client.get("/api/filters").json()["fields"] == ["架空Z", "架空A"]
    result = client.post(
        "/api/quiz-sessions",
        json={"grade": 2, "years": [2024]},
        headers={"Origin": "http://testserver"},
    )
    assert result.status_code == 200
    assert result.json()["questions"][0]["question_id"] == 2
    assert result.json()["questions"][0]["blanks"][0]["choices"] is None
    assert "correct_answer" not in result.text and "alt_answers" not in result.text
    with Session(engine) as db:
        db.get(Question, 2).deleted_at = datetime.now(UTC)
        db.commit()
    assert client.get("/api/filters").json()["fields"] == ["架空Z"]


def test_image_route_rejects_unsafe_path_and_anonymous(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        image = QuestionImage(question_id=1, image_path="images/q1.png")
        db.add(image)
        db.commit()
        image_id = image.question_image_id
    url = f"/api/questions/1/images/{image_id}"
    assert client.get(url).status_code == 401
    login_as(client, "learner")
    # 別の問題の番号では開けない
    assert client.get(f"/api/questions/2/images/{image_id}").status_code == 404
    with Session(engine) as db:
        db.get(QuestionImage, image_id).image_path = "../backend/pyproject.toml"
        db.commit()
    assert client.get(url).status_code == 400


def test_short_answer_is_not_served_unless_requested(database_api):
    """実DBの抽選でも、形式の指定がないときは記述（short_answer）を出さない。"""
    client, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.get(Question, 1).question_type = "short_answer"
        db.commit()
    login_as(client, "learner")
    body = {"grade": 2, "years": [2023, 2024], "fields": [], "mode": "random", "count": 10}
    served = client.post("/api/quiz-sessions", json=body, headers={"Origin": "http://testserver"})
    assert [q["question_id"] for q in served.json()["questions"]] == [2]
    body["question_types"] = ["short_answer"]
    requested = client.post(
        "/api/quiz-sessions", json=body, headers={"Origin": "http://testserver"}
    )
    assert [q["question_id"] for q in requested.json()["questions"]] == [1]


def test_short_answer_with_unregistered_answer_is_excluded_from_quiz(database_api):
    """正答も解答図も未登録の記述問題は、自己採点演習に出題しない。"""
    from app.models import BlankImage

    client, engine = database_api
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.get(Question, 1).question_type = "short_answer"
        db.get(Blank, 1).correct_answer = ""
        db.get(Question, 2).question_type = "short_answer"
        db.commit()
    login_as(client, "learner")
    body = {
        "grade": 2,
        "years": [2023, 2024],
        "fields": [],
        "mode": "random",
        "count": 10,
        "question_types": ["short_answer"],
    }
    res = client.post("/api/quiz-sessions", json=body, headers={"Origin": "http://testserver"})
    assert [q["question_id"] for q in res.json()["questions"]] == [2]

    # 解答図が登録されていれば正答テキストが空でも出題対象に含まれる
    with Session(engine) as db:
        db.add(BlankImage(blank_id=1, image_path="images/a1.png", purpose="explanation"))
        db.commit()
    res_with_img = client.post(
        "/api/quiz-sessions", json=body, headers={"Origin": "http://testserver"}
    )
    assert sorted(q["question_id"] for q in res_with_img.json()["questions"]) == [1, 2]
