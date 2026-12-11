"""Admin registration domain checks use fixture databases and fictional emails only."""

from datetime import UTC, datetime

import pytest
from conftest import login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import LoginSession, User

HEADERS = {"Origin": "http://testserver"}
PAYLOAD = {"name": "Test user", "role": "learner", "password": "test-password"}


@pytest.fixture(autouse=True)
def allowed_domains(monkeypatch):
    monkeypatch.setattr(settings, "registration_allowed_domains", ["example.com", "example.net"])


@pytest.mark.parametrize("role", ["learner", "admin"])
@pytest.mark.parametrize(
    "email",
    [
        "new@example.org",
        "new@sub.example.com",
        "new@example.com.attacker.com",
        "new@fakeexample.com",
    ],
)
def test_admin_rejects_unlisted_domains_before_hashing(database_api, monkeypatch, email, role):
    client, engine = database_api
    login_as(client)

    def unexpected_hash(password):
        raise AssertionError("Rejected registration must not hash or save a password")

    monkeypatch.setattr("app.services.users.hash_password", unexpected_hash)
    response = client.post(
        "/api/admin/users", json={**PAYLOAD, "email": email, "role": role}, headers=HEADERS
    )
    assert response.status_code == 403
    assert "detail" in response.json()
    assert "set-cookie" not in response.headers
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2
        assert db.scalar(select(func.count()).select_from(LoginSession)) == 1


@pytest.mark.parametrize("role", ["learner", "admin"])
@pytest.mark.parametrize("domain", ["EXAMPLE.COM", "example.net"])
def test_admin_accepts_each_configured_domain(database_api, role, domain):
    client, engine = database_api
    login_as(client)
    response = client.post(
        "/api/admin/users",
        json={**PAYLOAD, "email": f"new@{domain}", "role": role},
        headers=HEADERS,
    )
    assert response.status_code == 201
    assert response.json()["email"] == f"new@{domain.lower()}"
    assert response.json()["role"] == role
    with Session(engine) as db:
        saved = db.get(User, response.json()["user_id"])
        assert saved.login_id == f"new@{domain.lower()}"
        assert saved.password_hash != PAYLOAD["password"]


def test_admin_registration_requires_configured_domains(database_api, monkeypatch):
    client, engine = database_api
    login_as(client)
    monkeypatch.setattr(settings, "registration_allowed_domains", [])
    response = client.post(
        "/api/admin/users", json={**PAYLOAD, "email": "new@example.com"}, headers=HEADERS
    )
    assert response.status_code == 503
    assert client.get("/api/auth/me").status_code == 200
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2


def test_rejected_admin_registration_does_not_restore_or_modify_deleted_user(database_api):
    client, engine = database_api
    login_as(client, "learner")
    login_as(client)
    with Session(engine) as db:
        user = db.get(User, 2)
        user.login_id = "deleted@example.org"
        user.deleted_at = datetime.now(UTC)
        db.commit()
        original = (user.name, user.role, user.password_hash, user.deleted_at, user.version)
        sessions = set(db.scalars(select(LoginSession.token_digest)))

    response = client.post(
        "/api/admin/users", json={**PAYLOAD, "email": "deleted@example.org"}, headers=HEADERS
    )
    assert response.status_code == 403
    with Session(engine) as db:
        user = db.get(User, 2)
        assert (user.name, user.role, user.password_hash, user.deleted_at, user.version) == original
        assert set(db.scalars(select(LoginSession.token_digest))) == sessions


def test_existing_outside_domain_users_can_still_log_in_and_be_edited(database_api, monkeypatch):
    client, _ = database_api
    monkeypatch.setattr(settings, "registration_allowed_domains", ["example.net"])
    login_as(client, "learner")
    login_as(client)
    response = client.put(
        "/api/admin/users/2",
        json={"email": "learner@example.com", "name": "Updated name", "role": "learner"},
        headers=HEADERS,
    )
    assert response.status_code == 200
    assert response.json()["name"] == "Updated name"
