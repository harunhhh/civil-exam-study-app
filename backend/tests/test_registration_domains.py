"""Domain restrictions use fictional addresses and isolated fixture databases only."""

import pytest

pytestmark = pytest.mark.skip(reason="F18: 自己登録API (POST /api/auth/register) は廃止されました")
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, settings
from app.models import LoginSession, User

HEADERS = {"Origin": "http://testserver"}


@pytest.mark.parametrize(
    "email",
    [
        "new@example.net",
        "new@sub.example.com",
        "new@example.com.attacker.com",
        "new@fakeexample.com",
    ],
)
def test_unlisted_domain_is_rejected_without_writes(database_api, monkeypatch, email):
    client, engine = database_api
    monkeypatch.setattr(settings, "registration_allowed_domains", ["example.com"])
    response = client.post(
        "/api/auth/register", json={"email": email, "password": "test-password"}, headers=HEADERS
    )
    assert response.status_code == 403
    assert "set-cookie" not in response.headers
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2
        assert db.scalar(select(func.count()).select_from(LoginSession)) == 0


def test_empty_setting_blocks_registration_but_preserves_login(database_api, monkeypatch):
    client, engine = database_api
    monkeypatch.setattr(settings, "registration_allowed_domains", [])
    response = client.post(
        "/api/auth/register",
        json={"email": "new@example.com", "password": "test-password"},
        headers=HEADERS,
    )
    assert response.status_code == 503
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2
    response = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": "dummy-password!"},
        headers=HEADERS,
    )
    assert response.status_code == 200


def test_config_normalizes_case_and_registration_accepts_exact_domain(database_api, monkeypatch):
    client, _ = database_api
    config = Settings(_env_file=None, registration_allowed_domains=[" EXAMPLE.COM ", "example.com"])
    assert config.registration_allowed_domains == ["example.com"]
    monkeypatch.setattr(
        settings, "registration_allowed_domains", config.registration_allowed_domains
    )
    response = client.post(
        "/api/auth/register",
        json={"email": "new@EXAMPLE.COM", "password": "test-password"},
        headers=HEADERS,
    )
    assert response.status_code == 201


@pytest.mark.parametrize(
    "domain", ["", "*", "*.example.com", "@example.com", "example.com/", ".example.com"]
)
def test_invalid_configuration_does_not_allow_wildcards(domain):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, registration_allowed_domains=[domain])


def test_additional_configured_domain_can_register(database_api, monkeypatch):
    client, _ = database_api
    config = Settings(_env_file=None, registration_allowed_domains=["example.com", "example.net"])
    monkeypatch.setattr(
        settings, "registration_allowed_domains", config.registration_allowed_domains
    )
    response = client.post(
        "/api/auth/register",
        json={"email": "new@example.net", "password": "test-password"},
        headers=HEADERS,
    )
    assert response.status_code == 201
