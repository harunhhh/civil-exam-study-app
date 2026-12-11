from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from threading import Barrier

import pytest

pytestmark = pytest.mark.skip(reason="F18: 自己登録API (POST /api/auth/register) は廃止されました")
from fastapi import HTTPException
from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.passwords import hash_password, verify_password
from app.core.session_tokens import session_token_digest
from app.db.base import Base
from app.models import LoginSession, User
from app.schemas.auth import RegistrationRequest
from app.services.registration import register_learner

HEADERS = {"Origin": "http://testserver"}
PAYLOAD = {"email": "new@example.com", "password": "my-new-password!"}


@pytest.fixture(autouse=True)
def registration_domains(monkeypatch):
    monkeypatch.setattr(settings, "registration_allowed_domains", ["example.com"])


def test_register_login_logout_and_hashes(database_api):
    client, engine = database_api
    response = client.post("/api/auth/register", json=PAYLOAD, headers=HEADERS)
    assert response.status_code == 201, response.text
    user = response.json()
    assert set(user) == {"id", "email", "role"}
    assert user["email"] == PAYLOAD["email"] and user["role"] == "learner"
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "SameSite=lax" in response.headers["set-cookie"]
    token = response.cookies["shikaku_session"]
    with Session(engine) as db:
        saved = db.get(User, user["id"])
        assert saved.name == "new" and saved.deleted_at is None
        assert saved.password_hash != PAYLOAD["password"]
        assert verify_password(PAYLOAD["password"], saved.password_hash)
        stored = db.scalar(select(LoginSession).where(LoginSession.user_id == user["id"]))
        assert stored.token_digest == session_token_digest(token)
        assert stored.token_digest != token
    assert client.get("/api/auth/me").json() == user
    assert client.get("/api/admin/users").status_code == 403
    assert client.post("/api/auth/logout", headers=HEADERS).status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/auth/login", json=PAYLOAD, headers=HEADERS).json() == user


def test_register_normalizes_email_and_accepts_optional_name(database_api):
    client, _ = database_api
    response = client.post(
        "/api/auth/register",
        json={**PAYLOAD, "email": " New@EXAMPLE.COM ", "name": " 新しい学習者 "},
        headers=HEADERS,
    )
    assert response.status_code == 201
    assert response.json()["email"] == "new@example.com"
    assert client.post("/api/auth/register", json=PAYLOAD, headers=HEADERS).status_code == 409


@pytest.mark.parametrize("email", ["learner@example.com", "ADMIN@EXAMPLE.COM"])
def test_existing_account_is_not_changed(database_api, email):
    client, engine = database_api
    with Session(engine) as db:
        before = [
            (u.user_id, u.login_id, u.password_hash, u.role, u.name)
            for u in db.scalars(select(User).order_by(User.user_id))
        ]
    response = client.post("/api/auth/register", json={**PAYLOAD, "email": email}, headers=HEADERS)
    assert response.status_code == 409
    assert "set-cookie" not in response.headers
    with Session(engine) as db:
        assert [
            (u.user_id, u.login_id, u.password_hash, u.role, u.name)
            for u in db.scalars(select(User).order_by(User.user_id))
        ] == before
        assert db.scalar(select(func.count()).select_from(LoginSession)) == 0


def test_deleted_account_is_not_restored(database_api):
    client, engine = database_api
    with Session(engine) as db:
        db.get(User, 2).deleted_at = datetime.now(UTC)
        db.commit()
        original_hash = db.get(User, 2).password_hash
    response = client.post(
        "/api/auth/register", json={**PAYLOAD, "email": "learner@example.com"}, headers=HEADERS
    )
    assert response.status_code == 409
    with Session(engine) as db:
        assert db.get(User, 2).deleted_at is not None
        assert db.get(User, 2).password_hash == original_hash


@pytest.mark.parametrize(
    "changes",
    [
        {"email": "invalid"},
        {"password": "x" * 7},
        {"password": "x" * 25},
        {"role": "admin"},
        {"user_id": 1},
        {"name": " "},
    ],
)
def test_invalid_input_does_not_create_user(database_api, changes):
    client, engine = database_api
    assert (
        client.post("/api/auth/register", json={**PAYLOAD, **changes}, headers=HEADERS).status_code
        == 422
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2


def test_untrusted_origin_is_rejected(database_api):
    client, _ = database_api
    response = client.post(
        "/api/auth/register", json=PAYLOAD, headers={"Origin": "https://other.example"}
    )
    assert response.status_code == 403


@pytest.mark.parametrize("password", ["x" * 8, "x" * 24])
def test_registration_password_boundaries_can_log_in(database_api, password):
    client, _ = database_api
    payload = {**PAYLOAD, "password": password}
    response = client.post("/api/auth/register", json=payload, headers=HEADERS)
    assert response.status_code == 201
    assert client.post("/api/auth/logout", headers=HEADERS).status_code == 204
    assert client.post("/api/auth/login", json=payload, headers=HEADERS).status_code == 200


def test_existing_long_password_can_still_log_in(database_api):
    client, engine = database_api
    password = "x" * 25
    with Session(engine) as db:
        db.get(User, 2).password_hash = hash_password(password)
        db.commit()

    response = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": password},
        headers=HEADERS,
    )
    assert response.status_code == 200


def test_user_and_session_rollback_together(database_api):
    client, engine = database_api

    def fail_session(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("INSERT INTO SESSIONS"):
            # Trigger a real DB constraint error after the user INSERT.
            cursor.execute("INSERT INTO sessions (token_digest) VALUES ('invalid')")

    event.listen(engine, "before_cursor_execute", fail_session)
    try:
        response = client.post("/api/auth/register", json=PAYLOAD, headers=HEADERS)
    finally:
        event.remove(engine, "before_cursor_execute", fail_session)
    assert response.status_code == 409
    assert "set-cookie" not in response.headers
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2
        assert db.scalar(select(func.count()).select_from(LoginSession)) == 0


def test_concurrent_registration_creates_one_user_and_session(tmp_path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'register.db'}",
        connect_args={"timeout": 15, "check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    barrier = Barrier(2)

    def collide(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT USERS.USER_ID"):
            barrier.wait(timeout=10)

    event.listen(engine, "after_cursor_execute", collide)

    def attempt(token):
        with Session(engine) as db:
            try:
                register_learner(db, RegistrationRequest(**PAYLOAD), token)
                return 201
            except HTTPException as error:
                return error.status_code

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt, ["first-token", "second-token"]))
        assert sorted(results) == [201, 409]
        event.remove(engine, "after_cursor_execute", collide)
        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(User)) == 1
            assert db.scalar(select(func.count()).select_from(LoginSession)) == 1
    finally:
        engine.dispose()
