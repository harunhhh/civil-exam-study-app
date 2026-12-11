"""一次リンクのお知らせを実API・使い捨てDBで登録から完了まで確認する。"""

from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session
from test_first_exam_mock_connection import fixture
from test_mock_exam_flow import HEADERS
from test_mock_exam_reviewers import switch

from app.models import AnnouncementCheck, FirstExamAnswerLog


def test_primary_announcement_can_be_created_answered_and_completed(database_api):
    client, engine, _, _ = fixture(database_api)
    created = client.post(
        "/api/admin/announcements",
        json={"title": "一次の確認", "content": "一次問題を解く", "first_exam_question_ids": [1]},
        headers=HEADERS,
    )
    assert created.status_code == 201, created.text
    notice = created.json()
    assert notice["first_exam_question_ids"] == [1] and notice["question_ids"] == []
    switch(client, "learner")
    started = client.post(
        f"/api/announcements/{notice['announcement_id']}/practice", headers=HEADERS
    )
    assert started.status_code == 200, started.text
    state = started.json()
    assert state["start"]["examType"] == "first"
    assert state["questions"][0]["text"] == "架空の一次問題"
    url = f"/api/me/learning-sessions/{state['session_id']}"
    for action, answers in [("answer", {"1": "2．同じ語句"}), ("next", {})]:
        response = client.patch(
            url,
            json={
                "version": state["version"],
                "operation_id": str(uuid4()),
                "index": state["index"],
                "action": action,
                "answers": answers,
            },
            headers=HEADERS,
        )
        assert response.status_code == 200, response.text
        state = response.json()
    assert state["completed"] is True
    complete = client.post(
        f"/api/announcements/{notice['announcement_id']}/complete",
        json={"session_id": state["session_id"]},
        headers=HEADERS,
    )
    assert complete.status_code == 200 and complete.json()["checked"] is True
    with Session(engine) as db:
        assert db.get(AnnouncementCheck, (notice["announcement_id"], 2)) is not None
        assert db.scalar(select(FirstExamAnswerLog)).is_correct is True


def test_primary_announcement_rejects_missing_question_and_keeps_secondary_path(database_api):
    client, _, _, _ = fixture(database_api)
    for ids in ([999], [1, 999]):
        response = client.post(
            "/api/admin/announcements",
            json={"title": "存在確認", "content": "架空", "first_exam_question_ids": ids},
            headers=HEADERS,
        )
        assert response.status_code == 422, response.text
    response = client.post(
        "/api/admin/announcements",
        json={"title": "二次の確認", "content": "架空", "question_ids": [1]},
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    notice_id = response.json()["announcement_id"]
    switch(client, "learner")
    response = client.post(f"/api/announcements/{notice_id}/practice", headers=HEADERS)
    assert response.status_code == 200, response.text
    assert response.json()["start"].get("examType") != "first"
    assert (
        client.post(
            "/api/admin/announcements",
            json={"title": "権限確認", "content": "架空", "first_exam_question_ids": [1]},
            headers=HEADERS,
        ).status_code
        == 403
    )
