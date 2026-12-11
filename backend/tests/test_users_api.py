from datetime import UTC, datetime, timedelta

import pytest
from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import LoginSession, User

HEADERS = {"Origin": "http://testserver"}


@pytest.mark.parametrize("password", ["x" * 8, "x" * 24])
def test_admin_password_boundaries_are_accepted(database_api, password):
    client, _ = database_api
    login_as(client)
    response = client.post(
        "/api/admin/users",
        json={
            "email": f"boundary-{len(password)}@example.com",
            "name": "境界値確認",
            "role": "learner",
            "password": password,
        },
        headers=HEADERS,
    )
    assert response.status_code == 201
    assert (
        client.post(
            f"/api/admin/users/{response.json()['user_id']}/reset-password",
            json={"password": password},
            headers=HEADERS,
        ).status_code
        == 204
    )


@pytest.mark.parametrize("password", ["x" * 7, "x" * 25])
def test_admin_passwords_outside_boundaries_are_rejected(database_api, password):
    client, _ = database_api
    login_as(client)
    create_response = client.post(
        "/api/admin/users",
        json={
            "email": f"invalid-{len(password)}@example.com",
            "name": "境界値確認",
            "role": "learner",
            "password": password,
        },
        headers=HEADERS,
    )
    reset_response = client.post(
        "/api/admin/users/2/reset-password",
        json={"password": password},
        headers=HEADERS,
    )
    assert create_response.status_code == 422
    assert reset_response.status_code == 422
    assert password not in create_response.text
    assert password not in reset_response.text


def test_user_permissions_delete_restore_and_email_reuse(database_api):
    client, engine = database_api
    login_as(client, "learner")
    assert client.get("/api/admin/users").status_code == 403
    login_as(client)
    assert client.delete("/api/admin/users/1", headers=HEADERS).status_code == 400
    assert (
        client.put(
            "/api/admin/users/1",
            json={"email": "admin@example.com", "name": "架空", "role": "learner"},
            headers=HEADERS,
        ).status_code
        == 400
    )
    assert client.delete("/api/admin/users/2", headers=HEADERS).status_code == 204
    with Session(engine) as db:
        assert db.scalar(select(LoginSession).where(LoginSession.user_id == 2)) is None
    assert len(client.get("/api/admin/users?deleted=true").json()["items"]) == 1
    payload = {
        "email": "LEARNER@example.com",
        "name": "架空復元",
        "role": "learner",
        "password": "new-password!",
    }
    response = client.post("/api/admin/users", json=payload, headers=HEADERS)
    assert response.status_code == 201
    assert response.json()["user_id"] == 2 and response.json()["restored"]
    assert "password" not in response.text
    assert client.post("/api/admin/users", json=payload, headers=HEADERS).status_code == 400


def test_reset_revokes_cookie_and_old_deleted_user_cannot_restore(database_api):
    client, engine = database_api
    login_as(client, "learner")
    login_as(client)
    assert (
        client.post(
            "/api/admin/users/2/reset-password",
            json={"password": "changed-password!"},
            headers=HEADERS,
        ).status_code
        == 204
    )
    with Session(engine) as db:
        assert not db.scalars(select(LoginSession).where(LoginSession.user_id == 2)).all()
        db.get(User, 2).deleted_at = datetime.now(UTC) - timedelta(days=370)
        db.commit()
    assert client.post("/api/admin/users/2/restore", headers=HEADERS).status_code == 400
    assert client.get("/api/admin/users?per_page=1").json()["total"] == 1
    secret = "private-password!" * 100
    invalid = client.post(
        "/api/admin/users/1/reset-password", json={"password": secret}, headers=HEADERS
    )
    assert invalid.status_code == 422 and secret not in invalid.text
    assert (
        client.post(
            "/api/admin/users/2/restore", headers={"Origin": "https://invalid.example"}
        ).status_code
        == 403
    )


def test_user_directory_only_exposes_valid_session_presence_to_admin(database_api):
    client, engine = database_api
    login_as(client)
    with Session(engine) as db:
        db.add_all(
            [
                LoginSession(
                    user_id=2,
                    token_digest="a" * 64,
                    expires_at=datetime.now(UTC) - timedelta(seconds=1),
                ),
                LoginSession(
                    user_id=2,
                    token_digest="b" * 64,
                    expires_at=datetime.now(UTC) + timedelta(days=1),
                    replaced_at=datetime.now(UTC),
                ),
            ]
        )
        db.commit()
    users = client.get("/api/admin/users").json()["items"]
    assert next(row for row in users if row["user_id"] == 1)["has_active_session"] is True
    assert next(row for row in users if row["user_id"] == 2)["has_active_session"] is False
    with Session(engine) as db:
        db.add(
            LoginSession(
                user_id=2, token_digest="c" * 64, expires_at=datetime.now(UTC) + timedelta(days=1)
            )
        )
        db.commit()
    response = client.get("/api/admin/users")
    assert (
        next(row for row in response.json()["items"] if row["user_id"] == 2)["has_active_session"]
        is True
    )
    assert "token_digest" not in response.text and "expires_at" not in response.text
    assert (
        client.post(
            "/api/admin/users/2/reset-password",
            json={"password": "changed-password!"},
            headers=HEADERS,
        ).status_code
        == 204
    )
    assert (
        next(row for row in client.get("/api/admin/users").json()["items"] if row["user_id"] == 2)[
            "has_active_session"
        ]
        is False
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "learner@example.com", "password": "changed-password!"},
            headers=HEADERS,
        ).status_code
        == 200
    )
    assert client.get("/api/admin/users").status_code == 403
