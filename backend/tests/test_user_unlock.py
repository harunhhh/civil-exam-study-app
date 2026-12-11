from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User

HEADERS = {"Origin": "http://testserver"}


def fail_login(client, times=3):
    for _ in range(times):
        client.post(
            "/api/auth/login",
            json={"email": "learner@example.com", "password": "wrong-password"},
            headers=HEADERS,
        )


def learner(engine):
    with Session(engine) as db:
        return db.scalar(select(User).where(User.login_id == "learner@example.com"))


def test_admin_sees_lock_and_unlocks(database_api):
    client, engine = database_api
    fail_login(client)
    login_as(client)
    user_id = learner(engine).user_id
    version = learner(engine).version
    listed = client.get("/api/admin/users").json()["items"]
    assert next(row for row in listed if row["user_id"] == user_id)["locked_at"] is not None

    response = client.post(f"/api/admin/users/{user_id}/unlock", headers=HEADERS)
    assert response.status_code == 200
    assert response.json()["locked_at"] is None
    user = learner(engine)
    assert user.locked_at is None
    assert user.failed_login_count == 0
    # 解除では更新回数を変えない（開いていた編集画面からそのまま保存できる）
    assert user.version == version

    client.post("/api/auth/logout", headers=HEADERS)
    assert login_as(client, "learner").status_code == 200


def test_unlock_resets_failure_count_of_unlocked_user(database_api):
    client, engine = database_api
    fail_login(client, 2)
    login_as(client)
    user_id = learner(engine).user_id
    assert client.post(f"/api/admin/users/{user_id}/unlock", headers=HEADERS).status_code == 200
    assert learner(engine).failed_login_count == 0


def test_unlock_requires_admin_and_existing_user(database_api):
    client, engine = database_api
    login_as(client, "learner")
    user_id = learner(engine).user_id
    assert client.post(f"/api/admin/users/{user_id}/unlock", headers=HEADERS).status_code == 403
    client.post("/api/auth/logout", headers=HEADERS)
    login_as(client)
    assert client.post("/api/admin/users/9999/unlock", headers=HEADERS).status_code == 404
    assert client.post(f"/api/admin/users/{user_id}/unlock").status_code == 403


def test_password_reset_also_unlocks(database_api):
    client, engine = database_api
    fail_login(client)
    login_as(client)
    user_id = learner(engine).user_id
    response = client.post(
        f"/api/admin/users/{user_id}/reset-password",
        json={"password": "new-password!"},
        headers=HEADERS,
    )
    assert response.status_code == 204
    user = learner(engine)
    assert user.locked_at is None
    assert user.failed_login_count == 0
    client.post("/api/auth/logout", headers=HEADERS)
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "learner@example.com", "password": "new-password!"},
            headers=HEADERS,
        ).status_code
        == 200
    )


def test_out_of_range_password_length_is_not_counted(database_api):
    client, engine = database_api
    for password in ["x" * 7, "x" * 25, "x"]:
        response = client.post(
            "/api/auth/login",
            json={"email": "learner@example.com", "password": password},
            headers=HEADERS,
        )
        assert response.status_code == 401
    user = learner(engine)
    assert user.failed_login_count == 0
    assert user.locked_at is None
    # 8〜24文字の間違いは数える
    fail_login(client, 1)
    assert learner(engine).failed_login_count == 1


def test_failure_message_shows_remaining_attempts(database_api):
    client, _ = database_api

    def attempt(password="wrong-password"):
        return client.post(
            "/api/auth/login",
            json={"email": "learner@example.com", "password": password},
            headers=HEADERS,
        )

    first = attempt()
    assert first.status_code == 401
    assert "あと2回" in first.json()["detail"]
    short = attempt("x" * 7)
    assert "8〜24文字" in short.json()["detail"]
    assert "あと" not in short.json()["detail"]
    assert "あと1回" in attempt().json()["detail"]
    assert attempt().status_code == 403


def test_unregistered_email_does_not_show_lock_countdown(database_api):
    client, _ = database_api

    def attempt(email):
        return client.post(
            "/api/auth/login",
            json={"email": email, "password": "wrong-password"},
            headers=HEADERS,
        )

    for _ in range(3):
        res = attempt("Nobody@example.com")
        assert res.status_code == 401
        assert res.json()["detail"] == "メールアドレスまたはパスワードが正しくありません。"
        assert "あと" not in res.json()["detail"]
