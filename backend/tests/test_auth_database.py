from datetime import UTC, datetime, timedelta

from conftest import login_as
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.passwords import hash_password
from app.core.session_tokens import session_token_digest
from app.models import LoginSession, User


def test_database_login_logout_and_restart(database_api):
    client, engine = database_api
    response = login_as(client, "learner")
    token = response.cookies["shikaku_session"]
    with Session(engine) as db:
        record = db.scalar(select(LoginSession))
        assert record.token_digest == session_token_digest(token)
        assert record.token_digest != token
    assert client.get("/api/auth/me").json()["id"] == 2
    # 別Cookie jarからも永続化されたセッションを使える。
    client.cookies.clear()
    client.cookies.set("shikaku_session", token, path="/api")
    assert client.get("/api/auth/me").status_code == 200
    assert (
        client.post("/api/auth/logout", headers={"Origin": "http://testserver"}).status_code == 204
    )
    with Session(engine) as db:
        assert db.scalar(select(LoginSession)) is None


def test_database_expiry_and_deleted_user(database_api):
    client, engine = database_api
    login_as(client, "learner")
    with Session(engine) as db:
        db.scalar(select(LoginSession)).expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    assert client.get("/api/auth/me").status_code == 401
    login_as(client, "learner")
    with Session(engine) as db:
        db.get(User, 2).deleted_at = datetime.now(UTC)
        db.commit()
    assert client.get("/api/auth/me").status_code == 401
    # 削除された本人には、ロックではなく削除されたことを伝える。何度試しても変わらない
    for _ in range(3):
        result = client.post(
            "/api/auth/login",
            json={"email": "learner@example.com", "password": "dummy-password!"},
            headers={"Origin": "http://testserver"},
        )
        assert result.status_code == 403
        assert "削除されています" in result.json()["detail"]
    assert "shikaku_session" not in result.cookies


def test_new_login_replaces_other_sessions_of_same_user(database_api):
    client, engine = database_api
    first = login_as(client, "learner").cookies["shikaku_session"]
    admin = login_as(client, "admin").cookies["shikaku_session"]
    second = login_as(client, "learner").cookies["shikaku_session"]

    def me(token):
        client.cookies.clear()
        client.cookies.set("shikaku_session", token, path="/api")
        return client.get("/api/auth/me")

    # 同じユーザの前のログインは、理由つきの401になる
    replaced = me(first)
    assert replaced.status_code == 401
    assert "別の場所" in replaced.json()["detail"]
    assert me(second).status_code == 200
    # ほかのユーザのログインは変わらない
    assert me(admin).status_code == 200
    with Session(engine) as db:
        rows = {row.token_digest: row for row in db.scalars(select(LoginSession))}
        assert rows[session_token_digest(first)].replaced_at is not None
        assert rows[session_token_digest(second)].replaced_at is None
        assert rows[session_token_digest(admin)].replaced_at is None


def test_replaced_session_can_still_log_out(database_api):
    client, engine = database_api
    first = login_as(client, "admin").cookies["shikaku_session"]
    login_as(client, "admin")
    client.cookies.clear()
    client.cookies.set("shikaku_session", first, path="/api")
    response = client.post("/api/auth/logout", headers={"Origin": "http://testserver"})
    assert response.status_code == 204
    with Session(engine) as db:
        digests = set(db.scalars(select(LoginSession.token_digest)))
    assert session_token_digest(first) not in digests
    assert len(digests) == 1


def test_password_reset_during_login_leaves_no_session(database_api, monkeypatch):
    # 照合している間に管理者がパスワードを再設定した（ハッシュ更新とログイン状態の全削除）
    client, engine = database_api
    import app.services.auth as auth_service

    original = auth_service.verify_password

    def verify_then_reset(password, hashed):
        result = original(password, hashed)
        with Session(engine) as db:
            db.get(User, 2).password_hash = hash_password("new-password!")
            db.execute(delete(LoginSession).where(LoginSession.user_id == 2))
            db.commit()
        return result

    monkeypatch.setattr(auth_service, "verify_password", verify_then_reset)
    response = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": "dummy-password!"},
        headers={"Origin": "http://testserver"},
    )
    assert response.status_code == 401
    assert "shikaku_session" not in response.cookies
    with Session(engine) as db:
        assert db.scalar(select(LoginSession).where(LoginSession.user_id == 2)) is None


def test_user_deleted_during_login_leaves_no_session(database_api, monkeypatch):
    client, engine = database_api
    import app.services.auth as auth_service

    original = auth_service.verify_password

    def verify_then_delete(password, hashed):
        result = original(password, hashed)
        with Session(engine) as db:
            db.get(User, 2).deleted_at = datetime.now(UTC)
            db.commit()
        return result

    monkeypatch.setattr(auth_service, "verify_password", verify_then_delete)
    response = client.post(
        "/api/auth/login",
        json={"email": "learner@example.com", "password": "dummy-password!"},
        headers={"Origin": "http://testserver"},
    )
    assert response.status_code == 401
    with Session(engine) as db:
        assert db.scalar(select(LoginSession).where(LoginSession.user_id == 2)) is None
