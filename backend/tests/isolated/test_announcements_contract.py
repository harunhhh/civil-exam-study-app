"""実DB・SQLiteを作らず、権限・入力と完了の判定を検証する。"""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.routers.announcements import get_store, router
from app.schemas.announcements import AnnouncementInput
from app.schemas.auth import CurrentUser
from app.services.announcements import AnnouncementStore, completed_linked_questions, visible_to
from app.services.auth import get_current_user

NOW = datetime.now(UTC)
LEARNER = CurrentUser(id=2, email="learner@example.com", role="learner")
ADMIN = CurrentUser(id=1, email="admin@example.com", role="admin")


@pytest.mark.parametrize(
    "values",
    [
        {"title": " "},
        {"content": " "},
        {"target_audience": "individual"},
        {"question_ids": [1, 1]},
        {"question_ids": [0]},
        {"question_ids": [2**63]},
        {"expires_at": "2027-01-01T00:00:00"},
        {"user_id": 3},
    ],
)
def test_reject_invalid_input(values):
    with pytest.raises(ValidationError):
        AnnouncementInput.model_validate({"title": "連絡", "content": "本文", **values})


def test_visibility():
    row = SimpleNamespace(target_audience="learners", expires_at=None)
    assert visible_to(row, LEARNER, NOW)
    assert not visible_to(row, ADMIN, NOW)
    row.target_audience = "all"
    assert visible_to(row, ADMIN, NOW)
    row.expires_at = NOW
    assert not visible_to(row, LEARNER, NOW)


def completed_session():
    return SimpleNamespace(
        user_id=2,
        updated_at=NOW,
        state={
            "completed": True,
            "questions": [{"question_id": 5, "blanks": [{}, {}]}],
            "score": {"answered": 2},
        },
    )


def test_only_completed_own_linked_session_is_accepted():
    row = SimpleNamespace(created_at=NOW - timedelta(minutes=1))
    session = completed_session()
    assert completed_linked_questions(session, row, [5], 2)
    assert not completed_linked_questions(session, row, [5], 3)
    assert not completed_linked_questions(session, row, [6], 2)
    assert not completed_linked_questions(session, row, [], 2)
    session.state["completed"] = False
    assert not completed_linked_questions(session, row, [5], 2)


def test_skipped_or_old_learning_does_not_auto_check():
    row = SimpleNamespace(created_at=NOW - timedelta(minutes=1))
    session = completed_session()
    session.state["score"]["answered"] = 1
    assert not completed_linked_questions(session, row, [5], 2)
    session.state["score"]["answered"] = 2
    session.updated_at = NOW - timedelta(days=1)
    assert not completed_linked_questions(session, row, [5], 2)


def test_admin_cannot_check_or_expose_readers():
    db = MagicMock()
    row = SimpleNamespace(
        announcement_id=4,
        title="連絡",
        content="本文",
        target_audience="all",
        created_at=NOW,
        expires_at=None,
        starts_at=None,
        deleted_at=None,
        published_at=NOW,
        version=1,
        mock_exam_id=None,
    )
    db.get.return_value = row
    store = AnnouncementStore(db)
    store.question_ids = lambda _: [5]
    store.first_exam_question_ids = lambda _: []
    store.mock_exam_ids = lambda _: []
    result = store.public(row, ADMIN, admin=True)
    assert "checked" not in result
    assert "user_id" not in result and "readers" not in result
    with pytest.raises(HTTPException) as error:
        store.check(4, ADMIN, True)
    assert error.value.status_code == 403
    db.execute.assert_not_called()


@pytest.mark.parametrize(
    "path,method,body",
    [
        ("/api/admin/announcements", "post", {"title": "連絡", "content": "本文"}),
        ("/api/admin/announcements/1", "delete", None),
        ("/api/admin/announcements", "get", None),
    ],
)
def test_learner_cannot_manage(path, method, body):
    app = FastAPI()
    app.include_router(router)
    store = MagicMock()
    app.dependency_overrides[get_current_user] = lambda: LEARNER
    app.dependency_overrides[get_store] = lambda: store
    with TestClient(app) as client:
        result = client.request(method, path, json=body, headers={"Origin": "http://testserver"})
    assert result.status_code == 403
    assert not store.mock_calls


def test_untrusted_write_is_rejected_before_store():
    app = FastAPI()
    app.include_router(router)
    store = MagicMock()
    app.dependency_overrides[get_current_user] = lambda: ADMIN
    app.dependency_overrides[get_store] = lambda: store
    with TestClient(app) as client:
        result = client.post("/api/admin/announcements", json={"title": "連絡", "content": "本文"})
    assert result.status_code == 403
    store.create.assert_not_called()


def test_first_exam_question_validation_and_link():
    # 1次と2次の同時指定は拒否される
    with pytest.raises(ValidationError):
        AnnouncementInput(
            title="テスト",
            content="内容",
            question_ids=[1],
            first_exam_question_ids=[2],
        )

    # 1次問題と模擬試験の同時指定は拒否される
    with pytest.raises(ValidationError):
        AnnouncementInput(
            title="テスト",
            content="内容",
            mock_exam_ids=[1],
            first_exam_question_ids=[2],
        )

    # 1次問題の重複指定は拒否される
    with pytest.raises(ValidationError):
        AnnouncementInput(
            title="テスト",
            content="内容",
            first_exam_question_ids=[2, 2],
        )

    # 1次問題の単独指定は受け付けられる
    valid = AnnouncementInput(
        title="テスト",
        content="内容",
        first_exam_question_ids=[2, 3],
    )
    assert valid.first_exam_question_ids == [2, 3]


def test_first_exam_completed_session_is_accepted():
    row = SimpleNamespace(created_at=NOW - timedelta(minutes=1))
    session = SimpleNamespace(
        user_id=2,
        updated_at=NOW,
        state={
            "completed": True,
            "questions": [{"question_id": 10, "exam_type": "first", "blanks": [{}]}],
            "score": {"answered": 1},
        },
    )
    # 1次試験の問題ID 10 で完了判定
    assert completed_linked_questions(session, row, [], 2, first_exam_question_ids=[10])
    # 異なる問題IDの場合はFalse
    assert not completed_linked_questions(session, row, [], 2, first_exam_question_ids=[11])
