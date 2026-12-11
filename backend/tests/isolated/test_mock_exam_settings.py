"""実DBを作成・更新せず、設定の入力・権限・競合を確認する。"""

from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.routers.mock_exams import get_store, router
from app.schemas.auth import CurrentUser
from app.schemas.mock_exams import MockExamInput
from app.services.auth import get_current_user
from app.services.mock_exams import MockExamStore, validate_exam_references

BASE = {"title": "架空試験", "grade": "2", "time_limit_minutes": 60}


@pytest.mark.parametrize(
    "values",
    [
        {"title": " "},
        {"grade": "both"},
        {"time_limit_minutes": 0},
        {"time_limit_minutes": 481},
        {"question_ids": [1, 1]},
        {"question_ids": [0]},
        {"is_published": True},
        {"is_published": True, "question_ids": [1]},
        {"expected_updated_at": "2026-10-27T00:00:00"},
    ],
)
def test_invalid_input(values):
    with pytest.raises(ValidationError):
        MockExamInput.model_validate({**BASE, **values})


def test_publish_requires_question_and_reviewer():
    value = MockExamInput(**BASE, question_ids=[3, 2], reviewer_user_id=5, is_published=True)
    questions = [SimpleNamespace(question_id=i, grade=2, deleted_at=None) for i in [3, 2]]
    validate_exam_references(value, questions, SimpleNamespace(deleted_at=None))
    with pytest.raises(HTTPException):
        validate_exam_references(value, questions, SimpleNamespace(deleted_at=datetime.now(UTC)))
    questions[0].grade = 1
    with pytest.raises(HTTPException):
        validate_exam_references(value, questions, SimpleNamespace(deleted_at=None))


def test_missing_or_deleted_question_is_rejected():
    value = MockExamInput(**BASE, question_ids=[2])
    with pytest.raises(HTTPException):
        validate_exam_references(value, [], None)
    with pytest.raises(HTTPException):
        validate_exam_references(
            value, [SimpleNamespace(grade=2, deleted_at=datetime.now(UTC))], None
        )


def test_stale_exam_does_not_replace_questions():
    db = MagicMock()
    db.get.return_value = SimpleNamespace(mock_exam_id=9)
    db.execute.return_value.rowcount = 0
    payload = MockExamInput(**BASE, expected_updated_at=datetime.now(UTC))
    with pytest.raises(HTTPException) as error:
        MockExamStore(db).save(payload, 9)
    assert error.value.status_code == 409
    assert db.execute.call_count == 1
    db.add_all.assert_not_called()
    db.commit.assert_not_called()
    db.rollback.assert_called_once()


@pytest.mark.parametrize(
    "path,method,body",
    [
        ("/api/admin/mock-exams", "get", None),
        ("/api/admin/mock-exams", "post", BASE),
        ("/api/admin/mock-exams/1", "put", BASE),
    ],
)
def test_learner_cannot_manage_settings(path, method, body):
    app = FastAPI()
    app.include_router(router)
    store = MagicMock()
    app.dependency_overrides[get_store] = lambda: store
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=2, email="learner@example.com", role="learner"
    )
    with TestClient(app) as client:
        response = client.request(method, path, json=body, headers={"Origin": "http://testserver"})
    assert response.status_code == 403
    assert not store.mock_calls


def test_write_without_origin_is_rejected():
    app = FastAPI()
    app.include_router(router)
    store = MagicMock()
    app.dependency_overrides[get_store] = lambda: store
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=1, email="admin@example.com", role="admin"
    )
    with TestClient(app) as client:
        response = client.post("/api/admin/mock-exams", json=BASE)
    assert response.status_code == 403
    store.save.assert_not_called()


def test_application_registers_feature_routes_without_opening_database(monkeypatch):
    from app.db import session

    def forbid_database(*args, **kwargs):
        raise AssertionError("この試験でDBエンジンを作成してはいけません")

    monkeypatch.setattr(session, "create_engine", forbid_database)
    from app.main import create_app

    paths = create_app().openapi()["paths"]
    assert "/api/admin/mock-exams" in paths
    assert "/api/admin/mock-exams/{exam_id}/publication" in paths
    assert "/api/announcements/{notice_id}/complete" in paths
