"""小問配信・再編集・競合・旧リンクを、架空データの実APIで検証する。"""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions
from test_mock_exam_reviewers import switch

from app.models import AnnouncementLearningRun, AnnouncementRecipient, QuestionImage, SubQuestion


def payload(ids=None):
    return {
        "title": "小問配信",
        "content": "本文",
        "question_ids": [3],
        "question_selections": [{"question_id": 3, "sub_question_ids": ids or [102]}],
    }


def test_selected_subquestion_keeps_parent_context_and_resumes_only_its_notice(database_api):
    client, engine, _, _ = exam_with_subquestions(database_api)
    with Session(engine) as db:
        db.add_all(
            [
                QuestionImage(question_id=3, sub_question_number=0, image_path="images/common.png"),
                QuestionImage(question_id=3, sub_question_number=1, image_path="images/one.png"),
                QuestionImage(question_id=3, sub_question_number=2, image_path="images/two.png"),
            ]
        )
        db.commit()
    first = client.post("/api/admin/announcements", json=payload(), headers=HEADERS)
    assert first.status_code == 201, first.text
    notice = first.json()
    other = client.post("/api/admin/announcements", json=payload([101]), headers=HEADERS).json()
    switch(client, "learner")
    path = f"/api/announcements/{notice['announcement_id']}/practice"
    response = client.post(path, headers=HEADERS)
    assert response.status_code == 200, response.text
    state = response.json()
    assert len(state["questions"]) == 1
    question = state["questions"][0]
    assert question["text"] == "架空の記述{{解答}}"
    assert [sub["number"] for sub in question["sub_questions"]] == [2]
    assert [blank["blank_id"] for blank in question["blanks"]] == [4]
    assert len(question["images"]) == 2
    assert {i["sub_question_number"] for i in question["images"]} == {None, 2}
    assert client.get(path).json()["session_id"] == state["session_id"]
    assert client.get(f"/api/announcements/{other['announcement_id']}/practice").status_code == 404
    # 同じ親問題でも、別の小問の学習で完了チェックを付けられない。
    assert (
        client.post(
            f"/api/announcements/{other['announcement_id']}/complete",
            json={"session_id": state["session_id"]},
            headers=HEADERS,
        ).status_code
        == 409
    )


@pytest.mark.parametrize(
    "changes",
    [
        {"question_selections": [{"question_id": 3, "sub_question_ids": [999]}]},
        {"question_selections": [{"question_id": 3, "sub_question_ids": [101, 101]}]},
        {"question_selections": [{"question_id": 1, "sub_question_ids": [101]}]},
        {"question_selections": [{"question_id": 3, "sub_question_ids": []}]},
        {"first_exam_question_ids": [1]},
    ],
)
def test_invalid_or_mixed_selections_are_rejected(database_api, changes):
    client, _, _, _ = exam_with_subquestions(database_api)
    response = client.post(
        "/api/admin/announcements", json={**payload(), **changes}, headers=HEADERS
    )
    assert response.status_code == 422, response.text


def test_archived_subquestion_and_legacy_whole_question(database_api):
    client, engine, _, _ = exam_with_subquestions(database_api)
    with Session(engine) as db:
        db.get(SubQuestion, 102).archived = True
        db.commit()
    assert (
        client.post("/api/admin/announcements", json=payload(), headers=HEADERS).status_code == 422
    )
    with Session(engine) as db:
        db.get(SubQuestion, 102).archived = False
        db.commit()
    created = client.post(
        "/api/admin/announcements",
        json={
            "title": "既存の全体配信",
            "content": "本文",
            "question_ids": [3],
        },
        headers=HEADERS,
    )
    assert created.status_code == 201, created.text
    switch(client, "learner")
    state = client.post(
        f"/api/announcements/{created.json()['announcement_id']}/practice", headers=HEADERS
    )
    assert state.status_code == 200, state.text
    assert [sub["number"] for q in state.json()["questions"] for sub in q["sub_questions"]] == [
        1,
        2,
    ]


def test_edit_keeps_recipients_history_and_checks_version_and_ownership(database_api):
    client, engine, _, _ = exam_with_subquestions(database_api)
    created = client.post("/api/admin/announcements", json=payload(), headers=HEADERS).json()
    notice_id = created["announcement_id"]
    now = datetime.now(UTC)
    run_id = str(uuid4())
    with Session(engine) as db:
        recipient = db.scalar(
            select(AnnouncementRecipient).where(AnnouncementRecipient.announcement_id == notice_id)
        )
        db.add(
            AnnouncementLearningRun(
                run_id=run_id,
                recipient_id=recipient.recipient_id,
                started_at=now,
                completed_at=now,
                answers={"0": {"original": "保持する解答"}},
            )
        )
        db.commit()
        count = len(list(db.scalars(select(AnnouncementRecipient))))
    updated = client.put(
        f"/api/admin/announcements/{notice_id}",
        json={
            **payload([101]),
            "title": "変更後",
            "content": "編集済み本文",
            "version": created["version"],
        },
        headers=HEADERS,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["title"] == "変更後"
    assert updated.json()["question_selections"] == payload([101])["question_selections"]
    assert updated.json()["version"] == created["version"] + 1
    conflict = client.put(
        f"/api/admin/announcements/{notice_id}",
        json={
            **payload(),
            "version": created["version"],
        },
        headers=HEADERS,
    )
    assert conflict.status_code == 409
    with Session(engine) as db:
        assert db.get(AnnouncementLearningRun, run_id).answers == {
            "0": {"original": "保持する解答"}
        }
        assert len(list(db.scalars(select(AnnouncementRecipient)))) == count
    switch(client, "learner")
    assert (
        client.put(
            f"/api/admin/announcements/{notice_id}",
            json={
                **payload(),
                "version": updated.json()["version"],
            },
            headers=HEADERS,
        ).status_code
        == 403
    )
