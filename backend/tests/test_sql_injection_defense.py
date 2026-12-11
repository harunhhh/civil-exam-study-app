import pytest
from conftest import login_as
from sqlalchemy import event, func, select
from sqlalchemy.orm import Session

from app.db.auth import DatabaseSessionRepository, DatabaseUserRepository
from app.models import LoginSession, User


@pytest.mark.parametrize(
    "payload", ["' OR 1=1 --", "'; DROP TABLE users; --", "' UNION SELECT 1,2,3 --"]
)
def test_login_lookup_binds_attack_text_as_data(database_api, payload):
    _, engine = database_api
    statements = []

    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append((statement, parameters))

    event.listen(engine, "before_cursor_execute", capture)
    try:
        with Session(engine) as db:
            before = db.scalar(select(func.count()).select_from(User))
            assert DatabaseUserRepository(db).get_by_email(payload) is None
            assert db.scalar(select(func.count()).select_from(User)) == before
        query = next((sql, params) for sql, params in statements if "WHERE users.login_id" in sql)
        assert payload not in query[0]
        assert payload.lower() in query[1]
    finally:
        event.remove(engine, "before_cursor_execute", capture)


def test_session_lookup_and_delete_cannot_affect_other_sessions(database_api):
    client, engine = database_api
    login_as(client, "learner")
    with Session(engine) as db:
        before = list(db.scalars(select(LoginSession.token_digest)))
        assert before
        repo = DatabaseSessionRepository(db)
        attack = "' OR 1=1; DELETE FROM sessions; --"
        assert repo.get(attack) is None
        repo.delete(attack)
        assert list(db.scalars(select(LoginSession.token_digest))) == before
    assert client.get("/api/auth/me").status_code == 200


def test_sql_like_password_does_not_bypass_authentication(database_api):
    client, engine = database_api
    response = client.post(
        "/api/auth/login",
        headers={"Origin": "http://testserver"},
        json={"email": "learner@example.com", "password": "' OR '1'='1"},
    )
    assert response.status_code == 401
    assert "set-cookie" not in response.headers
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(LoginSession)) == 0


def test_sql_characters_are_preserved_without_executing_them(database_api):
    _, engine = database_api
    attack = "'; drop table users; --"
    with Session(engine) as db:
        user = User(login_id=attack, name="架空ユーザ", role="learner", password_hash="unused")
        db.add(user)
        db.commit()
        found = DatabaseUserRepository(db).get_by_email(attack)
        assert found.id == user.user_id
        assert db.get(User, 1) is not None
