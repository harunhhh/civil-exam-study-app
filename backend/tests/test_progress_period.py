"""成績確認で1次の区分（A・B／前期・後期）を絞り込めるよう、履歴と成績記録が区分を返す。"""

from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy.orm import Session

from app.models import AnswerLog, Blank, FirstExamAnswerLog, FirstExamQuestion, Question


def seed(engine):
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.add(Question(question_id=1, grade=2, year=2026, number=1, text="架空{{イ}}"))
        for qid, period in ((1, "前期"), (2, "後期")):
            db.add(
                FirstExamQuestion(
                    id=qid,
                    grade=2,
                    year=2026,
                    period=period,
                    number=qid,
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
        for log_id, qid, correct in ((1, 1, True), (2, 2, False)):
            db.add(
                FirstExamAnswerLog(
                    id=log_id,
                    user_id=2,
                    question_id=qid,
                    selected_choice=1 if correct else 2,
                    is_correct=correct,
                    answered_at=now,
                )
            )
        db.add(
            AnswerLog(
                answer_log_id=1,
                user_id=2,
                blank_id=1,
                answer="正答",
                is_correct=True,
                answered_at=now,
            )
        )
        db.commit()


def test_own_history_returns_first_exam_period(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    items = client.get("/api/me/answers?exam_type=first").json()["items"]
    assert sorted(item["period"] for item in items) == ["前期", "後期"]
    items = client.get("/api/me/answers?exam_type=all").json()["items"]
    assert sorted(item["period"] for item in items if item["exam_type"] == "first") == [
        "前期",
        "後期",
    ]


def test_grade_records_count_each_period_separately(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "admin")
    records = client.get("/api/admin/grades/records?exam_type=all").json()["records"]
    by_period = {row["period"]: (row["answered"], row["correct"]) for row in records}
    # 1次は区分ごとに分けて数え、2次は区分なし
    assert by_period == {"前期": (1, 1), "後期": (1, 0), None: (1, 1)}
