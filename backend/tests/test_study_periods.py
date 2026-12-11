"""学習期間（17）：学習中の切り替えで期間を始め・終え、試験と結び、期間で集計する。"""

from datetime import UTC, date, datetime, timedelta

from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AnswerLog, Blank, ExamDate, Question, StudyPeriod, User

H = {"Origin": "http://testserver"}


def seed(engine):
    with Session(engine) as db:
        db.add_all(
            [
                ExamDate(
                    exam_date_id=1, name="2級 第二次検定", exam_date=date(2099, 11, 1), grade="2"
                ),
                ExamDate(
                    exam_date_id=2, name="もっと先の試験", exam_date=date(2100, 1, 1), grade="2"
                ),
                Question(question_id=1, grade=2, year=2026, number=1, text="架空の問題{{イ}}"),
            ]
        )
        db.flush()
        db.add(Blank(blank_id=1, question_id=1, label="イ", correct_answer="答"))
        db.commit()


def answer(engine, correct=True, at=None):
    with Session(engine) as db:
        db.add(
            AnswerLog(
                user_id=2,
                blank_id=1,
                answer="答" if correct else "ちがう",
                is_correct=correct,
                answered_at=at or datetime.now(UTC),
            )
        )
        db.commit()


def settings(client, studying, exams=(1, 2)):
    response = client.put(
        "/api/me/exam-settings",
        json={
            "target_grade": "2",
            "is_studying": studying,
            "selected_exam_date_ids": list(exams),
        },
        headers=H,
    )
    assert response.status_code == 200, response.text


def test_period_follows_studying_links_nearest_exam_and_counts_answers(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    settings(client, True)
    answer(engine, True)
    answer(engine, False)
    mine = client.get("/api/me/study-periods")
    assert mine.headers["cache-control"] == "private, no-store"
    [period] = mine.json()["items"]
    # 選んだ試験日のうち、これからで一番近いものと結ぶ
    assert (period["exam_date_id"], period["exam_name"]) == (1, "2級 第二次検定")
    assert period["ended_at"] is None
    assert (period["answered"], period["correct"], period["accuracy_rate"]) == (2, 1, 50)

    # 管理者が学習中を外すと期間が終わる。もう一度学習中にすると新しい期間になる
    login_as(client)
    with Session(engine) as db:
        version = db.get(User, 2).version
    changed = client.patch(
        "/api/admin/users/2/study-status",
        json={"is_studying": False, "version": version},
        headers=H,
    )
    assert changed.status_code == 200, changed.text
    [ended] = client.get("/api/admin/users/2/study-periods").json()["items"]
    assert ended["ended_at"] is not None
    login_as(client, "learner")
    settings(client, True)
    periods = client.get("/api/me/study-periods").json()["items"]
    assert len(periods) == 2 and periods[0]["ended_at"] is None
    # 前の期間の解答は、新しい期間には数えない
    assert periods[0]["answered"] == 0 and periods[1]["answered"] == 2


def test_admin_corrects_period_with_change_log_conflict_and_overlap_checks(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    settings(client, True)
    settings(client, False)
    settings(client, True)
    login_as(client)
    current, old = client.get("/api/admin/users/2/study-periods").json()["items"]
    today = datetime.now(UTC).date()
    path = f"/api/admin/study-periods/{old['period_id']}"
    body = {
        "start_day": (today - timedelta(days=10)).isoformat(),
        "end_day": (today - timedelta(days=5)).isoformat(),
        "exam_date_id": 2,
        "version": old["version"],
    }
    assert (
        client.patch(path, json=body, headers={"Origin": "https://evil.example.com"}).status_code
        == 403
    )
    fixed = client.patch(path, json=body, headers=H)
    assert fixed.status_code == 200, fixed.text
    assert fixed.json()["exam_name"] == "もっと先の試験"
    # 古い更新回数のままでは保存しない
    assert client.patch(path, json=body, headers=H).status_code == 409
    log = client.get(f"{path}/changes").json()["items"]
    assert {row["field"] for row in log} >= {"start", "end", "started_at", "ended_at", "exam"}
    assert any(row["changed_by_name"] == "架空管理者" for row in log if row["field"] == "exam")
    # 続いている期間と重なる日付にはできない
    overlap = {**body, "end_day": today.isoformat(), "version": fixed.json()["version"]}
    assert client.patch(path, json=overlap, headers=H).status_code == 409
    # 続いている期間に終了日は入れられない（学習中を外すと終わる）
    open_body = {
        "start_day": today.isoformat(),
        "end_day": today.isoformat(),
        "exam_date_id": 1,
        "version": current["version"],
    }
    assert (
        client.patch(
            f"/api/admin/study-periods/{current['period_id']}", json=open_body, headers=H
        ).status_code
        == 422
    )


def test_period_grades_count_all_answers_of_people_studying_in_range(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    settings(client, True)
    answer(engine, True)
    old = datetime.now(UTC) - timedelta(days=40)
    answer(engine, False, at=old)  # 指定した期間の外
    login_as(client)
    today = datetime.now(UTC).date()
    data = client.get(
        "/api/admin/grades/study-periods",
        params={"start_day": (today - timedelta(days=1)).isoformat(), "end_day": today.isoformat()},
    ).json()
    [row] = data["items"]
    assert (row["user_id"], row["answered"], row["correct"]) == (2, 1, 1)
    assert row["exams"] == ["2級 第二次検定（2099-11-01）"]
    assert data["total"]["accuracy_rate"] == 100
    # 学習期間より前の日だけを指定すると、その人は対象にならない
    before = client.get(
        "/api/admin/grades/study-periods",
        params={
            "start_day": (today - timedelta(days=41)).isoformat(),
            "end_day": (today - timedelta(days=39)).isoformat(),
        },
    ).json()
    assert before["items"] == []
    assert (
        client.get(
            "/api/admin/grades/study-periods",
            params={
                "start_day": today.isoformat(),
                "end_day": (today - timedelta(days=1)).isoformat(),
            },
        ).status_code
        == 422
    )


def test_deleting_exam_date_keeps_period_and_its_exam_name(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    settings(client, True, exams=(1,))
    login_as(client)
    assert client.delete("/api/admin/exam-dates/1", headers=H).status_code == 204
    with Session(engine) as db:
        period = db.scalar(select(StudyPeriod))
        assert period.exam_date_id is None
        assert (period.exam_name, period.exam_day) == ("2級 第二次検定", date(2099, 11, 1))
