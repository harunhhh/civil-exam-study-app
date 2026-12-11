"""振り返りの問題文・小問・図。実DBを使用せず、既存の正答非公開を保つ。"""

from conftest import login_as
from sqlalchemy.orm import Session
from test_progress_period import seed

from app.models import Blank, FirstExamQuestion, QuestionImage, SubQuestion


def test_own_history_includes_only_relevant_problem_context(database_api):
    client, engine = database_api
    seed(engine)
    with Session(engine) as db:
        sub = SubQuestion(question_id=1, number=2, text="小問2の問題文")
        db.add(sub)
        db.flush()
        db.get(Blank, 1).sub_question_id = sub.sub_question_id
        for number in (0, 2, 3):
            db.add(
                QuestionImage(
                    question_id=1,
                    sub_question_number=number,
                    image_path=f"images/history-{number}.png",
                    label=f"図{number}",
                )
            )
        db.get(FirstExamQuestion, 1).image_file = "images/first-history.png"
        db.commit()
    login_as(client, "learner")
    response = client.get("/api/me/answers").json()
    item = response["items"][0]
    assert item["question_text"] == "架空{{イ}}"
    assert item["sub_question_number"] == 2
    assert item["sub_question_text"] == "小問2の問題文"
    assert [image["label"] for image in item["question_images"]] == ["図0", "図2"]
    assert "correct_answer" not in item
    assert "explanation" not in item
    first = client.get("/api/me/answers?exam_type=first").json()["items"]
    target = next(row for row in first if row["question_id"] == 1)
    assert target["question_text"] == "架空一次"
    assert len(target["question_choices"]) == 4
    assert target["question_images"][0]["url"] == "/api/mock-exams/first-questions/1/image"
    assert all("correct_answer" not in row and "explanation" not in row for row in first)


def test_combined_history_preserves_stage_and_pagination(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    combined = client.get("/api/me/answers?exam_type=all").json()
    assert combined["total"] == 3
    assert {item["question_text"] for item in combined["items"]} == {"架空一次", "架空{{イ}}"}
    assert all("correct_answer" not in item for item in combined["items"])
    page = client.get("/api/me/answers?exam_type=all&page=2&per_page=1").json()
    assert page["total"] == 3 and len(page["items"]) == 1
    assert page["items"][0]["question_text"]
