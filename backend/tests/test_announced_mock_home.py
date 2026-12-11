"""ホーム上部は有効なお知らせの配信模試だけ、個人用一覧は全公開模試。"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish
from test_mock_exam_reviewers import switch

from app.models import Announcement


def test_assigned_home_list_follows_announcements_without_restricting_personal_catalog(
    database_api,
):
    client, engine, first, payload = exam_with_subquestions(database_api)
    publish(client, first)
    second = client.post(
        "/api/admin/mock-exams", json={**payload, "title": "未配信の公開模試"}, headers=HEADERS
    ).json()
    publish(client, second)
    third = client.post(
        "/api/admin/mock-exams", json={**payload, "title": "追加の配信模試"}, headers=HEADERS
    ).json()
    publish(client, third)
    notice = client.post(
        "/api/admin/announcements",
        json={
            "title": "配信",
            "content": "受験してください",
            "target_audience": "learners",
            "mock_exam_ids": [first["mock_exam_id"], third["mock_exam_id"]],
        },
        headers=HEADERS,
    )
    assert notice.status_code == 201, notice.text
    notice_id = notice.json()["announcement_id"]
    deliveries = notice.json()["mock_exams"]
    delivery_ids = {row["delivery_exam_id"] for row in deliveries}
    source_ids = {first["mock_exam_id"], third["mock_exam_id"]}
    assert delivery_ids.isdisjoint(source_ids)
    for role in ("admin", "learner"):
        switch(client, role)
        assigned = client.get("/api/mock-exams?assigned_only=true").json()["items"]
        assert {row["mock_exam_id"] for row in assigned} == delivery_ids
        assert {row["source_mock_exam_id"] for row in assigned} == source_ids
        assert {row["announcement_id"] for row in assigned} == {notice_id}
        assert all(row["grading_mode"] == "peer" for row in assigned)
    personal = client.get("/api/mock-exams?individual=true").json()["items"]
    assert len(personal) == 3 and all(row["grading_mode"] == "individual" for row in personal)
    for key, value in [
        ("starts_at", datetime.now(UTC) + timedelta(days=1)),
        ("expires_at", datetime.now(UTC) - timedelta(days=1)),
        ("deleted_at", datetime.now(UTC)),
    ]:
        with Session(engine) as db:
            row = db.get(Announcement, notice_id)
            row.starts_at = None
            row.expires_at = None
            row.deleted_at = None
            setattr(row, key, value)
            db.commit()
        assert client.get("/api/mock-exams?assigned_only=true").json()["items"] == []
        assert len(client.get("/api/mock-exams?individual=true").json()["items"]) == 3


def test_expired_and_active_notice_deliveries_keep_independent_history(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    notice = client.post(
        "/api/admin/announcements",
        json={
            "title": "配信",
            "content": "受験してください",
            "target_audience": "learners",
            "mock_exam_id": exam["mock_exam_id"],
        },
        headers=HEADERS,
    ).json()
    end = datetime.now(UTC) - timedelta(hours=1)
    with Session(engine) as db:
        db.get(Announcement, notice["announcement_id"]).expires_at = end
        db.commit()
    switch(client, "learner")
    assert client.get("/api/mock-exams?assigned_only=true").json()["items"] == []
    history = client.get("/api/mock-exams?assigned_only=true&include_expired=true").json()["items"]
    assert len(history) == 1 and history[0]["delivery_status"] == "expired"
    assert history[0]["delivery_expires_at"]
    switch(client, "admin")
    response = client.post(
        "/api/admin/announcements",
        json={
            "title": "再配信",
            "content": "受験してください",
            "target_audience": "learners",
            "mock_exam_id": exam["mock_exam_id"],
        },
        headers=HEADERS,
    )
    assert response.status_code == 201
    switch(client, "learner")
    rows = client.get("/api/mock-exams?assigned_only=true&include_expired=true").json()["items"]
    assert len(rows) == 2
    assert len({row["mock_exam_id"] for row in rows}) == 2
    notices = {row["announcement_id"]: row for row in rows}
    assert notices[notice["announcement_id"]]["delivery_status"] == "expired"
    assert notices[notice["announcement_id"]]["delivery_expires_at"]
    active = notices[response.json()["announcement_id"]]
    assert active["delivery_status"] == "active" and active["delivery_expires_at"] is None
    assert rows[0]["announcement_id"] == response.json()["announcement_id"]
    current = client.get("/api/mock-exams?assigned_only=true").json()["items"]
    assert [row["mock_exam_id"] for row in current] == [active["mock_exam_id"]]
