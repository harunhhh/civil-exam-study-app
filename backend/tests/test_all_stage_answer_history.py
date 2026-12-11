from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy.orm import Session

from app.models import AnswerLog, Blank, FirstExamAnswerLog, FirstExamQuestion, Question, User


def seed(engine):
    with Session(engine) as db:
        db.add(
            User(
                user_id=3,
                login_id="other@example.com",
                name="架空の他人",
                role="learner",
                password_hash="dummy",
            )
        )
        db.add(Question(question_id=1, grade=2, year=2026, number=1, text="架空{{イ}}"))
        db.add(
            FirstExamQuestion(
                id=1,
                grade=2,
                year=2026,
                number=1,
                text="架空一次",
                choice_1="A",
                choice_2="B",
                choice_3="C",
                choice_4="D",
                correct_choice=1,
            )
        )
        db.flush()
        db.add(Blank(blank_id=1, question_id=1, label="イ", correct_answer="正答"))
        db.flush()
        for user_id in (2, 3):
            db.add(
                FirstExamAnswerLog(
                    id=user_id - 1,
                    user_id=user_id,
                    question_id=1,
                    selected_choice=1,
                    is_correct=True,
                    answered_at=datetime(2026, 10, 30, 9, tzinfo=UTC),
                )
            )
            db.add(
                AnswerLog(
                    answer_log_id=user_id - 1,
                    user_id=user_id,
                    blank_id=1,
                    answer="自分の回答" if user_id == 2 else "他人の秘密",
                    is_correct=False,
                    answered_at=datetime(2026, 10, 30, 10, tzinfo=UTC),
                )
            )
        db.commit()


def test_all_history_pages_namespaces_and_own_answer_privacy(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    pages = []
    for page in (1, 2, 3):
        response = client.get(f"/api/me/answers?exam_type=all&per_page=1&page={page}")
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["total"] == 2
        assert data["progress"]["answered_count"] == 2
        assert "他人の秘密" not in response.text
        assert all("correct_answer" not in item for item in data["items"])
        pages.append(data["items"])
    assert [items[0]["exam_type"] for items in pages[:2]] == ["second", "first"]
    assert [items[0]["answer_log_id"] for items in pages[:2]] == [1, 1]
    assert pages[2] == []
    for stage in ("first", "second"):
        assert client.get("/api/me/answers?exam_type=" + stage).json()["total"] == 1
    assert client.get("/api/me/answers?exam_type=all&written_only=true").json()["total"] == 0


def test_admin_all_history_and_stable_ties(database_api):
    client, engine = database_api
    seed(engine)
    with Session(engine) as db:
        db.get(FirstExamAnswerLog, 1).answered_at = datetime(2026, 10, 30, 10, tzinfo=UTC)
        db.commit()
    login_as(client, "admin")
    response = client.get("/api/admin/learners/2/answers?exam_type=all")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["total"] == 2
    assert [item["exam_type"] for item in data["items"]] == ["first", "second"]
    assert all("correct_answer" in item for item in data["items"])
    assert client.get("/api/admin/learners/999/answers?exam_type=all").status_code == 404
