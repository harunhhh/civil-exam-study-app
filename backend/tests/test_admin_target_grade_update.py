from datetime import UTC, date, datetime

import pytest
from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ExamDate, User, UserExamDate

HEADERS = {"Origin": "http://testserver"}
URL = "/api/admin/users/2/target-grade"


@pytest.mark.parametrize("grade", [None, "1", "2", "both"])
def test_grade_update_preserves_studying_selected_dates_and_identity(database_api, grade):
    client, engine = database_api
    with Session(engine) as db:
        user = db.get(User, 2)
        user.is_studying = False
        exam = ExamDate(name="確認用試験", exam_date=date(2026, 11, 15))
        db.add(exam)
        db.flush()
        db.add(
            UserExamDate(user_id=2, exam_date_id=exam.exam_date_id, created_at=datetime.now(UTC))
        )
        db.commit()
        original = (user.login_id, user.name, user.role, user.password_hash, user.is_studying)
        exam_id = exam.exam_date_id
    login_as(client)
    response = client.patch(URL, json={"target_grade": grade, "version": 1}, headers=HEADERS)
    assert response.status_code == 200
    assert response.json()["target_grade"] == grade
    assert response.json()["version"] == 2
    with Session(engine) as db:
        user = db.get(User, 2)
        assert (
            user.login_id,
            user.name,
            user.role,
            user.password_hash,
            user.is_studying,
        ) == original
        assert list(
            db.scalars(select(UserExamDate.exam_date_id).where(UserExamDate.user_id == 2))
        ) == [exam_id]


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"target_grade": "1"},
        {"target_grade": "3", "version": 1},
        {"target_grade": 1, "version": 1},
        {"target_grade": "both", "version": 1, "is_studying": False},
    ],
)
def test_invalid_or_extra_grade_input_is_rejected(database_api, payload):
    client, _ = database_api
    login_as(client)
    assert client.patch(URL, json=payload, headers=HEADERS).status_code == 422


def test_grade_requires_admin_origin_active_learner_and_current_version(database_api):
    client, engine = database_api
    payload = {"target_grade": "2", "version": 1}
    assert client.patch(URL, json=payload, headers=HEADERS).status_code == 401
    login_as(client, role="learner")
    assert client.patch(URL, json=payload, headers=HEADERS).status_code == 403
    login_as(client)
    assert client.patch(URL, json=payload).status_code == 403
    assert (
        client.patch("/api/admin/users/1/target-grade", json=payload, headers=HEADERS).status_code
        == 400
    )
    assert (
        client.patch("/api/admin/users/999/target-grade", json=payload, headers=HEADERS).status_code
        == 404
    )
    assert client.patch(URL, json=payload, headers=HEADERS).status_code == 200
    assert (
        client.patch(URL, json={"target_grade": "1", "version": 1}, headers=HEADERS).status_code
        == 409
    )
    with Session(engine) as db:
        user = db.get(User, 2)
        assert user.target_grade == "2"
        user.deleted_at = datetime.now(UTC)
        db.commit()
    assert (
        client.patch(URL, json={"target_grade": "1", "version": 2}, headers=HEADERS).status_code
        == 404
    )
