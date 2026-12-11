from datetime import date, timedelta

from conftest import login_as
from sqlalchemy.orm import Session

from app.models import ExamDate
from app.services.exam_dates import today_in_japan

HEADERS = {"Origin": "http://testserver"}


def add_dates(engine):
    today = today_in_japan()
    rows = [
        ("過去の試験", today - timedelta(days=1), "1"),
        ("2級の試験", today + timedelta(days=30), "2"),
        ("今日の試験", today, None),
        ("1級の試験", today + timedelta(days=10), "1"),
    ]
    with Session(engine) as db:
        db.add_all(ExamDate(name=name, exam_date=day, grade=grade) for name, day, grade in rows)
        db.commit()
    return today


def test_learner_lists_upcoming_exam_dates_in_order(database_api):
    client, engine = database_api
    today = add_dates(engine)
    login_as(client, "learner")
    response = client.get("/api/exam-dates")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3
    assert [row["name"] for row in body["items"]] == ["今日の試験", "1級の試験", "2級の試験"]
    first = body["items"][0]
    assert set(first) == {"exam_date_id", "name", "exam_date", "grade", "version"}
    assert date.fromisoformat(first["exam_date"]) == today
    assert first["grade"] is None


def test_exam_dates_are_paged(database_api):
    client, engine = database_api
    add_dates(engine)
    login_as(client, "learner")
    second = client.get("/api/exam-dates?page=2&per_page=2").json()
    assert second["total"] == 3
    assert [row["name"] for row in second["items"]] == ["2級の試験"]
    assert client.get("/api/exam-dates?per_page=101").status_code == 422


def test_exam_dates_require_login(database_api):
    client, _ = database_api
    assert client.get("/api/exam-dates").status_code == 401


def test_exam_dates_route_and_openapi_have_one_paged_contract(database_api):
    from app.routers.exam_dates import router

    client, _ = database_api
    matching = [
        r
        for r in router.routes
        if getattr(r, "path", None) == "/api/exam-dates" and "GET" in getattr(r, "methods", set())
    ]
    assert len(matching) == 1
    parameters = client.get("/openapi.json").json()["paths"]["/api/exam-dates"]["get"]["parameters"]
    assert {p["name"] for p in parameters} >= {"page", "per_page", "include_past", "grade"}


def test_filters_and_pagination_work_together(database_api):
    client, engine = database_api
    add_dates(engine)
    login_as(client, "learner")
    response = client.get("/api/exam-dates?grade=1&include_past=true&page=2&per_page=1")
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 3
    assert body["items"][0]["name"] == "今日の試験"
    assert body["page"] == 2 and body["per_page"] == 1
    assert client.get("/api/exam-dates?grade=3").status_code == 422
    assert client.get("/api/exam-dates?page=0").status_code == 422
