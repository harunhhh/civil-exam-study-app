"""STEP 3-B: 本物の社員情報・PostgreSQL不要の認証API単体テスト。"""

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.config import settings
from app.core.passwords import hash_password
from app.core.session_tokens import session_token_digest
from app.main import create_app
from app.schemas.auth import CurrentUser
from app.services.auth import (
    ACCOUNT_DELETED,
    AuthSession,
    AuthUser,
    get_session_repository,
    get_user_repository,
    require_admin,
)

ORIGIN = "http://testserver"


@dataclass
class DummyUserRepository:
    users: dict[int, AuthUser]

    def get_by_email(self, email: str) -> AuthUser | None:
        return next((v for v in self.users.values() if v.email.lower() == email), None)

    def get_by_id(self, user_id: int) -> AuthUser | None:
        return self.users.get(user_id)


@dataclass
class DummySessionRepository:
    records: dict[str, AuthSession] = field(default_factory=dict)
    created_digests: list[str] = field(default_factory=list)

    def create(
        self,
        token_digest: str,
        user_id: int,
        expires_at: datetime,
        password_hash: str | None = None,
    ) -> bool:
        self.records[token_digest] = AuthSession(user_id=user_id, expires_at=expires_at)
        self.created_digests.append(token_digest)
        return True

    def get(self, token_digest: str) -> AuthSession | None:
        return self.records.get(token_digest)

    def delete(self, token_digest: str) -> None:
        self.records.pop(token_digest, None)


@pytest.fixture
def auth_setup():
    user = AuthUser(
        id=1,
        email="employee@example.co.jp",
        role="learner",
        password_hash=hash_password("sample-password!"),
    )
    admin = AuthUser(
        id=2,
        email="admin@example.co.jp",
        role="admin",
        password_hash=hash_password("admin-password!"),
    )
    disabled = AuthUser(
        id=3,
        email="disabled@example.co.jp",
        role="learner",
        password_hash=hash_password("disabled-password!"),
        is_active=False,
    )
    users = DummyUserRepository({1: user, 2: admin, 3: disabled})
    sessions = DummySessionRepository()
    app = create_app()
    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_session_repository] = lambda: sessions

    @app.get("/api/admin/test-only")
    def test_only_route(user: CurrentUser = Depends(require_admin)):
        return {"id": user.id}

    with TestClient(app) as client:
        yield client, users, sessions
    app.dependency_overrides.clear()


def signin(client: TestClient, email="employee@example.co.jp", password="sample-password!"):
    return client.post(
        "/api/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": email, "password": password},
    )


def test_login_without_database_returns_503(tmp_path, monkeypatch) -> None:
    # マイグレーション未適用の一時DBで確認し、開発DBを読まない。
    from app.db.session import get_engine

    monkeypatch.setattr(
        settings,
        "database_url",
        SecretStr(f"sqlite:///{tmp_path / 'empty.db'}"),
    )
    get_engine.cache_clear()
    with TestClient(create_app()) as client:
        result = client.post(
            "/api/auth/login",
            json={"email": "someone@example.co.jp", "password": "random"},
            headers={"Origin": ORIGIN},
        )
    assert result.status_code == 503
    assert "shikaku_session" not in result.cookies
    get_engine().dispose()
    get_engine.cache_clear()


def test_login_sets_http_only_cookie_and_returns_safe_user(auth_setup) -> None:
    client, _, sessions = auth_setup
    result = signin(client)
    assert result.status_code == 200
    assert result.json() == {"id": 1, "email": "employee@example.co.jp", "role": "learner", "name": ""}
    cookie = result.headers["set-cookie"]
    assert "httponly" in cookie.lower()
    assert "samesite=lax" in cookie.lower()
    assert "path=/api" in cookie.lower()
    assert "password" not in result.text.lower()
    assert len(sessions.records) == 1


def test_session_store_only_receives_hash(auth_setup) -> None:
    client, _, sessions = auth_setup
    result = signin(client)
    token = result.cookies["shikaku_session"]
    assert token not in sessions.records
    assert session_token_digest(token) in sessions.records
    assert len(token) >= 40


def test_me_returns_current_user_after_login(auth_setup) -> None:
    client, _, _ = auth_setup
    assert signin(client).status_code == 200
    response = client.get("/api/auth/me")
    assert response.status_code == 200
    assert response.json()["id"] == 1


def test_me_without_cookie_returns_401_with_test_repos(auth_setup) -> None:
    client, _, _ = auth_setup
    assert client.get("/api/auth/me").status_code == 401


def test_bad_password_and_unknown_user_share_error(auth_setup) -> None:
    client, _, sessions = auth_setup
    bad = signin(client, password="incorrect")
    unknown = signin(client, email="absent@example.co.jp")
    assert bad.status_code == unknown.status_code == 401
    assert bad.json() == unknown.json()
    assert not sessions.records


def test_inactive_account_rejected(auth_setup) -> None:
    # 削除された本人（パスワードが正しい）には、削除されたことを伝える
    client, _, sessions = auth_setup
    result = signin(client, "disabled@example.co.jp", "disabled-password!")
    assert result.status_code == 403
    assert result.json()["detail"] == ACCOUNT_DELETED
    assert "shikaku_session" not in result.cookies
    assert sessions.records == {}


def test_inactive_account_with_wrong_password_looks_unregistered(auth_setup) -> None:
    # パスワードを知らない人には、登録されていないアドレスと同じ表示にする
    client, _, _ = auth_setup
    deleted = signin(client, "disabled@example.co.jp", "wrong-password!")
    unknown = signin(client, "nobody@example.co.jp", "wrong-password!")
    assert deleted.status_code == unknown.status_code == 401
    assert deleted.json()["detail"] == unknown.json()["detail"]
    assert "削除" not in deleted.json()["detail"]


def test_logout_revokes_session_and_clears_cookie(auth_setup) -> None:
    client, _, sessions = auth_setup
    assert signin(client).status_code == 200
    assert len(sessions.records) == 1
    logout = client.post("/api/auth/logout", headers={"Origin": ORIGIN})
    assert logout.status_code == 204
    assert logout.content == b""
    assert len(sessions.records) == 0
    assert client.get("/api/auth/me").status_code == 401


def test_expired_session_rejected(auth_setup) -> None:
    client, _, sessions = auth_setup
    signin(client)
    key = next(iter(sessions.records))
    sessions.records[key] = AuthSession(1, datetime.now(UTC) - timedelta(seconds=1))
    assert client.get("/api/auth/me").status_code == 401


def test_forged_cookie_rejected(auth_setup) -> None:
    client, _, _ = auth_setup
    client.cookies.set("shikaku_session", "forged-value", path="/api")
    assert client.get("/api/auth/me").status_code == 401


def test_user_deactivation_invalidates_session(auth_setup) -> None:
    client, users, _ = auth_setup
    signin(client)
    old = users.users[1]
    users.users[1] = AuthUser(
        id=old.id,
        email=old.email,
        role=old.role,
        password_hash=old.password_hash,
        is_active=False,
    )
    assert client.get("/api/auth/me").status_code == 401


def test_learner_cannot_call_admin_route(auth_setup) -> None:
    client, _, _ = auth_setup
    signin(client)
    assert client.get("/api/admin/test-only").status_code == 403


def test_admin_can_call_admin_route(auth_setup) -> None:
    client, _, _ = auth_setup
    signin(client, "admin@example.co.jp", "admin-password!")
    assert client.get("/api/admin/test-only").json() == {"id": 2}


def test_login_rejects_wrong_origin(auth_setup) -> None:
    client, _, _ = auth_setup
    result = client.post(
        "/api/auth/login",
        json={"email": "employee@example.co.jp", "password": "sample-password!"},
        headers={"Origin": "https://evil.example.com"},
    )
    assert result.status_code == 403


def test_login_rejects_missing_origin_and_referer(auth_setup) -> None:
    client, _, _ = auth_setup
    result = client.post(
        "/api/auth/login",
        json={"email": "employee@example.co.jp", "password": "sample-password!"},
    )
    assert result.status_code == 403


def test_login_allows_vite_origin(auth_setup) -> None:
    client, _, _ = auth_setup
    result = client.post(
        "/api/auth/login",
        json={"email": "employee@example.co.jp", "password": "sample-password!"},
        headers={"Origin": "http://localhost:5173"},
    )
    assert result.status_code == 200


def test_logout_rejects_wrong_origin(auth_setup) -> None:
    client, _, sessions = auth_setup
    signin(client)
    result = client.post("/api/auth/logout", headers={"Origin": "https://evil.example.com"})
    assert result.status_code == 403
    assert len(sessions.records) == 1


def test_login_validates_email(auth_setup) -> None:
    client, _, _ = auth_setup
    result = client.post(
        "/api/auth/login",
        json={"email": "not-an-email", "password": "pw"},
        headers={"Origin": ORIGIN},
    )
    assert result.status_code == 422


def test_cookie_secure_flag_follows_configuration(monkeypatch, auth_setup) -> None:
    monkeypatch.setattr(settings, "session_cookie_secure", True)
    client, _, _ = auth_setup
    result = signin(client)
    assert "secure" in result.headers["set-cookie"].lower()


@pytest.mark.parametrize(
    ("remember", "ttl_name"),
    [
        (None, "session_ttl_seconds"),
        (False, "session_ttl_seconds"),
        (True, "remember_session_ttl_seconds"),
    ],
)
def test_remember_login_sets_longer_session_and_cookie(auth_setup, remember, ttl_name) -> None:
    client, _, sessions = auth_setup
    body = {"email": "employee@example.co.jp", "password": "sample-password!"}
    if remember is not None:
        body["remember"] = remember
    before = datetime.now(UTC)
    result = client.post("/api/auth/login", headers={"Origin": ORIGIN}, json=body)
    assert result.status_code == 200
    ttl = getattr(settings, ttl_name)
    # Cookie と DB の期限をそろえる。保持しないときは今までどおり8時間
    assert f"max-age={ttl}" in result.headers["set-cookie"].lower()
    [stored] = sessions.records.values()
    expected = before + timedelta(seconds=ttl)
    assert expected <= stored.expires_at <= expected + timedelta(seconds=5)


def test_remember_login_session_still_expires(auth_setup) -> None:
    # 使っても延ばさないので、30日を過ぎたら保持していても使えない
    client, _, sessions = auth_setup
    result = client.post(
        "/api/auth/login",
        headers={"Origin": ORIGIN},
        json={"email": "employee@example.co.jp", "password": "sample-password!", "remember": True},
    )
    token = result.cookies["shikaku_session"]
    assert client.get("/api/auth/me").status_code == 200
    stored = sessions.records[session_token_digest(token)]
    sessions.records[session_token_digest(token)] = AuthSession(
        user_id=stored.user_id, expires_at=datetime.now(UTC) - timedelta(seconds=1)
    )
    assert client.get("/api/auth/me").status_code == 401


def test_api_openapi_documents_auth() -> None:
    with TestClient(create_app()) as client:
        result = client.get("/openapi.json")
    assert result.status_code == 200
    assert "/api/auth/login" in result.json()["paths"]
    assert "/api/auth/logout" in result.json()["paths"]
    assert "/api/auth/me" in result.json()["paths"]


def test_validation_does_not_echo_password(auth_setup) -> None:
    client, _, _ = auth_setup
    secret = "hidden-super-long-password-!" * 50
    result = client.post(
        "/api/auth/login",
        json={"email": "employee@example.co.jp", "password": secret},
        headers={"Origin": ORIGIN},
    )
    assert result.status_code == 422
    assert secret not in result.text
    assert result.json() == {"detail": "ログインの入力形式が正しくありません。"}


def test_no_cookie_returns_401_even_without_database() -> None:
    with TestClient(create_app()) as client:
        response = client.get("/api/auth/me")
    assert response.status_code == 401
