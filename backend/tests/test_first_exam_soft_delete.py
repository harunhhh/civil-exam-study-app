"""一次問題の削除・復元と出題経路の整合性。既存DBには接続しない。"""

from datetime import UTC, datetime, timedelta
from random import Random
from unittest.mock import Mock

import pytest
from conftest import login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_first_exam_mock_connection import fixture as mock_fixture
from test_mock_exam_flow import HEADERS, start
from test_mock_exam_reviewers import switch

from app.db.quiz import DatabaseQuestionRepository
from app.models import FirstExamAnswerLog, FirstExamQuestion, MockExamAttempt
from app.schemas.learning_session import LearningStart
from app.schemas.quiz import QuizRequest
from app.services.learning_sessions import latest_learning, start_learning
from app.services.question_browser import browse

URL = "/api/admin/first-exam-questions"
PAYLOAD = {
    "grade": 2,
    "year": 2026,
    "period": "前期",
    "number": 1,
    "text": "架空問題",
    "choice_1": "A",
    "choice_2": "B",
    "choice_3": "C",
    "choice_4": "D",
    "correct_choice": 1,
    "alt_choices": "3",
    "image_file": "images/fixture.png",
}


def created(database_api):
    client, engine = database_api
    login_as(client)
    response = client.post(URL, json=PAYLOAD, headers=HEADERS)
    assert response.status_code == 200, response.text
    return client, engine, response.json()


def test_delete_and_restore_preserve_id_answers_image_and_history(database_api, monkeypatch):
    client, engine, original = created(database_api)
    qid = original["id"]
    switch(client, "learner")
    assert (
        client.post(
            "/api/answers",
            json={
                "question_id": qid,
                "exam_type": "first",
                "answers": [{"blank_id": qid, "answer": "3"}],
            },
            headers=HEADERS,
        ).status_code
        == 200
    )
    switch(client, "admin")
    mark = Mock(side_effect=AssertionError("削除・復元で画像を廃棄しない"))
    monkeypatch.setattr("app.routers.first_exam_questions.mark_stale", mark)
    assert client.delete(f"{URL}/{qid}", headers=HEADERS).status_code == 200
    assert client.get(URL).json()["total"] == 0
    deleted = client.get(URL, params={"deleted": True}).json()
    assert deleted["total"] == 1 and deleted["items"][0]["deleted_at"]
    with Session(engine) as db:
        row = db.get(FirstExamQuestion, qid)
        assert row.image_file == original["image_file"] and row.alt_choices == "3"
        assert db.scalar(select(func.count()).select_from(FirstExamAnswerLog)) == 1
    restored = client.post(f"{URL}/{qid}/restore", headers=HEADERS)
    assert restored.status_code == 200, restored.text
    assert restored.json()["id"] == qid and restored.json()["deleted_at"] is None
    assert client.get(URL).json()["total"] == 1
    assert client.get(URL, params={"deleted": True}).json()["total"] == 0
    with Session(engine) as db:
        assert db.scalar(select(FirstExamAnswerLog)).is_correct is True
    mark.assert_not_called()


def test_deleted_question_cannot_be_edited_or_graded(database_api):
    client, engine, original = created(database_api)
    qid = original["id"]
    assert client.delete(f"{URL}/{qid}", headers=HEADERS).status_code == 200
    edited = client.put(
        f"{URL}/{qid}",
        json={
            **PAYLOAD,
            "text": "書き換え禁止",
            "expected_updated_at": original["updated_at"],
        },
        headers=HEADERS,
    )
    assert edited.status_code == 409
    switch(client, "learner")
    for reveal in (False, True):
        assert (
            client.post(
                "/api/answers",
                json={
                    "question_id": qid,
                    "exam_type": "first",
                    "reveal_only": reveal,
                    "answers": [{"blank_id": qid, "answer": "1"}],
                },
                headers=HEADERS,
            ).status_code
            == 404
        )
    with Session(engine) as db:
        assert db.get(FirstExamQuestion, qid).text == PAYLOAD["text"]
        assert db.scalar(select(func.count()).select_from(FirstExamAnswerLog)) == 0


def test_all_selection_modes_and_saved_learning_exclude_deleted_question(database_api):
    client, engine, original = created(database_api)
    with Session(engine) as db:
        learning = start_learning(
            db,
            2,
            LearningStart(
                grade=2,
                examType="first",
                questionType="choice",
                mode="random",
                count=1,
            ),
        )
        assert learning.questions[0].question_id == original["id"]
    assert client.delete(f"{URL}/{original['id']}", headers=HEADERS).status_code == 200
    with Session(engine) as db:
        repo = DatabaseQuestionRepository(db)
        assert repo.find_first_exam_candidates(2, [], []) == []
        assert repo.get_filter_options(2, "first").years == ()
        for mode in ("random", "wrong_only", "mock_exam"):
            assert (
                repo.sample_candidates(
                    QuizRequest(
                        grade=2,
                        mode=mode,
                        count=1,
                        exam_type="first",
                    ),
                    Random(0),
                    2,
                )
                == []
            )
        assert browse(db, 2, 2, None, None, 1, 50, "first")["total"] == 0
        resumed = latest_learning(db, 2, 2)
        assert resumed.unavailable == [0]
    assert client.post(f"{URL}/{original['id']}/restore", headers=HEADERS).status_code == 200
    with Session(engine) as db:
        assert latest_learning(db, 2, 2).unavailable == []
        assert len(DatabaseQuestionRepository(db).find_first_exam_candidates(2, [], [])) == 1


def test_restore_guard_and_repeated_delete_do_not_extend_retention(database_api):
    client, engine, original = created(database_api)
    qid = original["id"]
    assert client.post(f"{URL}/{qid}/restore", headers=HEADERS).status_code == 400
    assert client.post(f"{URL}/9999/restore", headers=HEADERS).status_code == 404
    old = datetime.now(UTC) - timedelta(days=366)
    with Session(engine) as db:
        db.get(FirstExamQuestion, qid).deleted_at = old
        db.commit()
    assert client.delete(f"{URL}/{qid}", headers=HEADERS).status_code == 404
    assert client.post(f"{URL}/{qid}/restore", headers=HEADERS).status_code == 400
    with Session(engine) as db:
        assert db.get(FirstExamQuestion, qid).deleted_at.replace(tzinfo=UTC) == old
    switch(client, "learner")
    assert client.delete(f"{URL}/{qid}", headers=HEADERS).status_code == 403
    assert client.post(f"{URL}/{qid}/restore", headers=HEADERS).status_code == 403


@pytest.mark.parametrize("finished", [False, True])
def test_primary_mock_references_and_existing_attempts_survive_deletion(database_api, finished):
    client, engine, exam, payload = mock_fixture(database_api)
    switch(client, "learner")
    attempt = start(client, exam)
    url = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish"
    command = {"version": attempt["version"], "answers": {"0": {"1": "2．同じ語句"}}}
    if finished:
        assert client.post(url, json=command, headers=HEADERS).status_code == 200
    switch(client, "admin")
    assert client.delete(f"{URL}/1", headers=HEADERS).status_code == 200
    assert client.post("/api/admin/mock-exams", json=payload, headers=HEADERS).status_code == 422
    switch(client, "learner")
    if not finished:
        # 受験中に削除された問題は採点しないが、終了はできる（回答は受験記録に残る）
        response = client.post(url, json=command, headers=HEADERS)
        assert response.status_code == 200, response.text
        assert response.json()["review"] == []
    else:
        assert client.post(url, json=command, headers=HEADERS).json()["review"][0]["results"]
    with Session(engine) as db:
        row = db.get(MockExamAttempt, attempt["attempt_id"])
        assert row.finished_at is not None and row.answers == command["answers"]
        assert db.scalar(select(func.count()).select_from(FirstExamAnswerLog)) == int(finished)
    # 別ユーザの新規受験開始は拒否し、削除済み参照を黙って欠落させない。
    switch(client, "admin")
    assert (
        client.post(
            f"/api/mock-exams/{exam['mock_exam_id']}/attempts",
            json={"section_key": "main"},
            headers=HEADERS,
        ).status_code
        == 409
    )


def test_purge_primary_retention_and_shared_image_protection(tmp_path, monkeypatch, database_api):
    from scripts import purge_deleted

    _client, engine, original = created(database_api)
    images = tmp_path / "images"
    images.mkdir()
    (images / "fixture.png").write_bytes(b"test-only")
    monkeypatch.setattr(purge_deleted, "DATA_DIR", tmp_path)
    with Session(engine) as db:
        db.get(FirstExamQuestion, original["id"]).deleted_at = datetime.now(UTC) - timedelta(
            days=366
        )
        db.add(FirstExamQuestion(**{**PAYLOAD, "number": 2, "image_file": "fixture.png"}))
        db.commit()
    now = datetime.now(UTC)
    assert purge_deleted.purge(engine, now, dry_run=True).first_exam_questions == 1
    with Session(engine) as db:
        assert db.get(FirstExamQuestion, original["id"]) is not None
    result = purge_deleted.purge(engine, now)
    assert result.first_exam_questions == 1 and result.image_files == 0
    assert (images / "fixture.png").is_file()
    with Session(engine) as db:
        assert db.get(FirstExamQuestion, original["id"]) is None
        kept = db.scalar(select(FirstExamQuestion))
        kept.deleted_at = now - timedelta(days=364)
        db.commit()
    assert purge_deleted.purge(engine, now).first_exam_questions == 0
    with Session(engine) as db:
        db.scalar(select(FirstExamQuestion)).deleted_at = now - timedelta(days=366)
        db.commit()
    assert purge_deleted.purge(engine, now).image_files == 1
    assert not (images / "fixture.png").exists()


def test_deleted_primary_cannot_be_linked_or_started_from_announcement(database_api):
    client, _engine, _exam, _payload = mock_fixture(database_api)
    body = {"title": "削除確認", "content": "架空", "first_exam_question_ids": [1]}
    before = client.post("/api/admin/announcements", json=body, headers=HEADERS)
    assert before.status_code == 201, before.text
    notice_id = before.json()["announcement_id"]
    assert client.delete(f"{URL}/1", headers=HEADERS).status_code == 200
    assert client.post("/api/admin/announcements", json=body, headers=HEADERS).status_code == 422
    switch(client, "learner")
    assert (
        client.post(f"/api/announcements/{notice_id}/practice", headers=HEADERS).status_code == 409
    )
    switch(client, "admin")
    assert client.post(f"{URL}/1/restore", headers=HEADERS).status_code == 200
    switch(client, "learner")
    assert (
        client.post(f"/api/announcements/{notice_id}/practice", headers=HEADERS).status_code == 200
    )
