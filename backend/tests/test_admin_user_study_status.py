from datetime import UTC, datetime

import pytest
from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User

HEADERS = {"Origin": "http://testserver"}


@pytest.mark.parametrize("grade", [None, "1", "2", "both"])
@pytest.mark.parametrize("studying", [False, True])
def test_admin_list_exposes_saved_learner_settings(database_api, grade, studying):
    client, engine = database_api
    with Session(engine) as db:
        user = db.get(User, 2)
        user.target_grade, user.is_studying = grade, studying
        db.commit()
    login_as(client)
    response = client.get("/api/admin/users")
    assert response.status_code == 200
    user = next(row for row in response.json()["items"] if row["user_id"] == 2)
    assert user["target_grade"] == grade
    assert user["is_studying"] is studying
    assert "password_hash" not in user


def test_learner_cannot_read_other_users_settings(database_api):
    client, _ = database_api
    login_as(client, role="learner")
    assert client.get("/api/admin/users").status_code == 403


def test_admin_operations_keep_learner_settings(database_api):
    client, engine = database_api
    with Session(engine) as db:
        user = db.get(User, 2)
        user.target_grade, user.is_studying = "both", False
        user.locked_at, user.failed_login_count = datetime.now(UTC), 3
        db.commit()
    login_as(client)
    response = client.put(
        "/api/admin/users/2",
        json={"email": "learner@example.com", "name": "変更後", "role": "learner"},
        headers=HEADERS,
    )
    assert response.status_code == 200
    assert response.json()["target_grade"] == "both"
    assert response.json()["is_studying"] is False
    unlocked = client.post("/api/admin/users/2/unlock", headers=HEADERS)
    assert unlocked.status_code == 200
    assert unlocked.json()["target_grade"] == "both"
    assert unlocked.json()["is_studying"] is False
    assert (
        client.post(
            "/api/admin/users/2/reset-password",
            json={"password": "another-password!"},
            headers=HEADERS,
        ).status_code
        == 204
    )
    assert client.delete("/api/admin/users/2", headers=HEADERS).status_code == 204
    deleted = client.get("/api/admin/users?deleted=true").json()["items"][0]
    assert (deleted["target_grade"], deleted["is_studying"]) == ("both", False)
    restored = client.post("/api/admin/users/2/restore", headers=HEADERS)
    assert restored.status_code == 200
    assert (restored.json()["target_grade"], restored.json()["is_studying"]) == ("both", False)
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.user_id == 2))
        assert (user.target_grade, user.is_studying) == ("both", False)


def test_admin_cannot_write_study_fields_via_user_edit(database_api):
    client, _ = database_api
    login_as(client)
    response = client.put(
        "/api/admin/users/2",
        json={
            "email": "learner@example.com",
            "name": "学習者",
            "role": "learner",
            "target_grade": "1",
            "is_studying": False,
        },
        headers=HEADERS,
    )
    assert response.status_code == 422
