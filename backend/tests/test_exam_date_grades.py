from datetime import UTC, date, datetime, time, timedelta, timezone

from conftest import login_as
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import AnswerLog, ExamDate

JST = timezone(timedelta(hours=9))


def at(day, hour=12):
    return datetime.combine(day, time(hour), tzinfo=JST)


def setup(engine):
    add_dummy_questions(engine)  # 問題はどちらも2級
    with Session(engine) as db:
        db.add_all(
            [
                ExamDate(name="2級 前期", exam_date=date(2026, 6, 1), grade="2"),
                ExamDate(name="1級", exam_date=date(2026, 8, 1), grade="1"),
                ExamDate(name="2級 後期", exam_date=date(2026, 10, 1), grade="2"),
            ]
        )
        logs = [
            (date(2026, 5, 31), True),  # 前期の前日 → 前期
            (date(2026, 6, 1), False),  # 前期の当日（境目）→ 後期
            (date(2026, 9, 30), None),  # 後期の前日・採点待ち → 後期
            (date(2026, 10, 1), True),  # 後期の当日 → どこにも入らない
        ]
        db.add_all(
            AnswerLog(user_id=2, blank_id=1, answer="架空", is_correct=ok, answered_at=at(day))
            for day, ok in logs
        )
        # 日本時間の 6/1 0:30 は UTC では 5/31。日本の日付で 6/1（後期）に数える
        db.add(
            AnswerLog(
                user_id=2,
                blank_id=1,
                answer="架空",
                is_correct=True,
                answered_at=datetime(2026, 5, 31, 15, 30, tzinfo=UTC),
            )
        )
        db.commit()


def test_grades_are_counted_between_exam_dates_of_the_same_grade(database_api):
    client, engine = database_api
    setup(engine)
    login_as(client)
    body = client.get("/api/admin/grades/exam-dates").json()
    exams = {exam["name"]: exam for exam in body["exam_dates"]}
    assert exams["2級 前期"]["period_start"] is None
    assert exams["2級 前期"]["period_end"] == "2026-05-31"
    # 間の1級の試験日は飛ばし、同じ2級の前期から数える
    assert exams["2級 後期"]["period_start"] == "2026-06-01"
    assert exams["2級 後期"]["period_end"] == "2026-09-30"

    counts = {
        next(e["name"] for e in body["exam_dates"] if e["exam_date_id"] == row["exam_date_id"]): row
        for row in body["records"]
    }
    earlier = counts["2級 前期"]
    assert (earlier["user_id"], earlier["answered"], earlier["correct"], earlier["pending"]) == (
        2,
        1,
        1,
        0,
    )
    later = counts["2級 後期"]
    assert (later["answered"], later["correct"], later["pending"]) == (3, 1, 1)
    # 1級の試験日には2級の問題の解答を数えない
    assert "1級" not in counts


def test_exam_date_grades_are_admin_only(database_api):
    client, _ = database_api
    login_as(client, "learner")
    assert client.get("/api/admin/grades/exam-dates").status_code == 403
