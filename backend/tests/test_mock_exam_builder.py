"""模擬試験の部・混合出題・採点者設定を架空のSQLiteで確認する。"""

from datetime import UTC, datetime

import pytest
from conftest import login_as
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.models import ExperienceFormat, User

HEADERS = {"Origin": "http://testserver"}
BASE = {"title": "架空の模擬試験", "grade": "2", "time_limit_minutes": 135, "exam_stage": "2"}


def test_listing_stays_in_title_order_and_filters_before_pagination(database_api):
    client, _ = setup(database_api)
    exams = []
    for title in ["C模試", "A模試", "B模試"]:
        response = client.post(
            "/api/admin/mock-exams",
            json={**BASE, "title": title, "question_ids": [1], "reviewer_user_id": 4},
            headers=HEADERS,
        )
        assert response.status_code == 201, response.text
        exams.append(response.json())
    target = exams[2]
    response = client.patch(
        f"/api/admin/mock-exams/{target['mock_exam_id']}/publication",
        json={"is_published": True, "expected_updated_at": target["updated_at"]},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    base = "/api/admin/mock-exams"
    assert [row["title"] for row in client.get(base).json()["items"]] == ["A模試", "B模試", "C模試"]
    assert [row["title"] for row in client.get(base + "?published=true").json()["items"]] == [
        "B模試"
    ]
    assert [row["title"] for row in client.get(base + "?published=false").json()["items"]] == [
        "A模試",
        "C模試",
    ]


def setup(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.add(
            ExperienceFormat(
                experience_format_id=1,
                title="架空の経験記述",
                grade="2",
                prompt_config='{"sections":[{"label":"経験","hint":"記入","max_chars":100}]}',
                is_active=True,
                created_at=now,
                updated_at=now,
            )
        )
        db.add(
            User(
                user_id=3,
                name="休止中",
                login_id="rest@example.com",
                role="learner",
                password_hash="not-used",
                is_studying=False,
            )
        )
        db.add(
            User(
                user_id=4,
                name="採点者",
                login_id="reviewer@example.com",
                role="learner",
                password_hash="not-used",
                is_studying=True,
            )
        )
        db.commit()
    login_as(client)
    return client, engine


def section(key="main", minutes=135, items=None):
    return {"key": key, "time_limit_minutes": minutes, "items": items or []}


def test_mixed_sources_round_trip_and_conflicting_updates(database_api):
    client, _ = setup(database_api)
    parts = [section(items=[{"experience_format_id": 1}, {"question_id": 1}])]
    response = client.post(
        "/api/admin/mock-exams", json={**BASE, "sections": parts}, headers=HEADERS
    )
    assert response.status_code == 201, response.text
    created = response.json()
    assert created["question_ids"] == [1]
    assert created["sections"][0]["items"] == [
        {"question_id": None, "experience_format_id": 1},
        {"question_id": 1, "experience_format_id": None},
    ]
    path = f"/api/admin/mock-exams/{created['mock_exam_id']}"
    changed = client.put(
        path,
        json={
            **BASE,
            "sections": [section(minutes=170, items=[{"question_id": 1}])],
            "expected_updated_at": created["updated_at"],
        },
        headers=HEADERS,
    )
    assert changed.status_code == 200, changed.text
    stale = client.put(
        path,
        json={**BASE, "sections": parts, "expected_updated_at": created["updated_at"]},
        headers=HEADERS,
    )
    assert stale.status_code == 409
    current = client.get("/api/admin/mock-exams").json()["items"][0]
    assert current["time_limit_minutes"] == 170
    assert len(current["sections"][0]["items"]) == 1


@pytest.mark.parametrize(
    "parts",
    [
        [section("morning", 150), section("afternoon", 120)],
        [section("morning", 180)],
        [section("afternoon", 100)],
    ],
)
def test_primary_parts_and_custom_times_can_be_saved_as_drafts(database_api, parts):
    client, _ = setup(database_api)
    response = client.post(
        "/api/admin/mock-exams",
        json={**BASE, "grade": "1", "exam_stage": "1", "sections": parts},
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    assert response.json()["time_limit_minutes"] == sum(
        part["time_limit_minutes"] for part in parts
    )
    assert response.json()["exam_stage"] == "1"
    assert [part["key"] for part in response.json()["sections"]] == [part["key"] for part in parts]


@pytest.mark.parametrize(
    "extra",
    [
        {"sections": [section(items=[{"question_id": 1}, {"question_id": 1}])]},
        {"sections": [section(items=[{"question_id": 1, "experience_format_id": 1}])]},
        {"sections": [section("morning")]},
        {"exam_stage": "1", "sections": [section(items=[{"experience_format_id": 1}])]},
        {"exam_stage": "1", "sections": [section(items=[{"question_id": 1}])]},
        {"grade": "1", "sections": [section(items=[{"experience_format_id": 1}])]},
        {"sections": [section(items=[{"experience_format_id": 999}])]},
        {"sections": [section(minutes=0)]},
        {"sections": [section(minutes=481)]},
        {"sections": [section(items=[])], "is_published": True, "reviewer_user_id": 4},
    ],
)
def test_invalid_sources_parts_and_publication_are_rejected(database_api, extra):
    client, _ = setup(database_api)
    response = client.post("/api/admin/mock-exams", json={**BASE, **extra}, headers=HEADERS)
    assert response.status_code == 422, response.text
    assert client.get("/api/admin/mock-exams").json()["items"] == []


def test_assign_before_answers_and_preserve_winner_on_conflict(database_api):
    client, _ = setup(database_api)
    exam = client.post(
        "/api/admin/mock-exams", json={**BASE, "reviewer_user_id": 1}, headers=HEADERS
    ).json()
    path = f"/api/admin/mock-exams/{exam['mock_exam_id']}/reviewer-assignments"
    data = client.get(path).json()
    assert {person["user_id"] for person in data["examinees"]} == {2, 4}
    assert next(p for p in data["candidates"] if p["user_id"] == 3)["is_studying"] is False
    payload = {
        "expected_updated_at": data["updated_at"],
        "assignments": [{"examinee_user_id": 2, "reviewer_user_id": 4}],
    }
    response = client.put(path, json=payload, headers=HEADERS)
    assert response.status_code == 200, response.text
    assert response.json()["updated_at"] != data["updated_at"]
    payload["assignments"][0]["reviewer_user_id"] = 1
    assert client.put(path, json=payload, headers=HEADERS).status_code == 409
    current = client.get(path).json()
    assert (
        next(person for person in current["examinees"] if person["user_id"] == 2)["reviewer"][
            "user_id"
        ]
        == 4
    )


def test_unfilled_draft_slots_keep_number_and_order(database_api):
    client, _ = setup(database_api)
    payload = {**BASE, "sections": [section(items=[None, {"question_id": 1}, None])]}
    response = client.post("/api/admin/mock-exams", json=payload, headers=HEADERS)
    assert response.status_code == 201, response.text
    saved = response.json()
    assert saved["sections"][0]["items"] == [
        None,
        {"question_id": 1, "experience_format_id": None},
        None,
    ]
    payload.update(is_published=True, reviewer_user_id=4, expected_updated_at=saved["updated_at"])
    assert (
        client.put(
            f"/api/admin/mock-exams/{saved['mock_exam_id']}", json=payload, headers=HEADERS
        ).status_code
        == 422
    )
