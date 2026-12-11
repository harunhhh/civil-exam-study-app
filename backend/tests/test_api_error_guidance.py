from datetime import UTC, datetime, timedelta

from conftest import login_as
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.core.config import settings
from app.core.error_messages import DATABASE_UNAVAILABLE
from app.db.session import get_engine
from app.main import create_app
from app.models import AnswerLog, LoginSession


def test_invalid_database_configuration_returns_safe_actionable_503(monkeypatch):
    get_engine.cache_clear()
    monkeypatch.setattr(settings, "database_url", SecretStr("invalid-private-database-password"))
    with TestClient(create_app()) as client:
        response = client.post(
            "/api/auth/login",
            json={"email": "dummy@example.com", "password": "private-input-password!"},
            headers={"Origin": "http://testserver"},
        )
        assert response.status_code == 503
        assert response.json() == {"detail": DATABASE_UNAVAILABLE}
        assert "private" not in response.text
        assert client.get("/api/health").status_code == 200
    get_engine.cache_clear()


def test_database_http_errors_are_guided_without_changing_other_http_errors():
    app = create_app()

    @app.get("/probe-db-error")
    def unavailable():
        raise HTTPException(
            503,
            "DBを利用できません。接続とマイグレーションを確認してください。",
            headers={"Retry-After": "5"},
        )

    @app.get("/probe-other-error")
    def other():
        raise HTTPException(429, "採点中です。", headers={"Retry-After": "2"})

    with TestClient(app) as client:
        response = client.get("/probe-db-error")
        assert response.status_code == 503
        assert response.json()["detail"] == DATABASE_UNAVAILABLE
        assert response.headers["Retry-After"] == "5"
        other_response = client.get("/probe-other-error")
        assert other_response.status_code == 429
        assert other_response.json()["detail"] == "採点中です。"
        assert other_response.headers["Retry-After"] == "2"


def test_expired_session_says_to_login_again(database_api):
    client, engine = database_api
    login_as(client, "learner")
    with Session(engine) as db:
        db.query(LoginSession).first().expires_at = datetime.now(UTC) - timedelta(seconds=1)
        db.commit()
    response = client.get("/api/auth/me")
    assert response.status_code == 401
    assert "もう一度ログイン" in response.json()["detail"]


def test_stale_question_and_blank_errors_offer_next_action(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    for payload, code, words in (
        ({"question_id": 999, "answers": []}, 404, "選び直して"),
        ({"question_id": 1, "sub_question_number": 2, "answers": []}, 404, "開き直して"),
        ({"question_id": 1, "answers": [{"blank_id": 2, "answer": "架空"}]}, 400, "開き直して"),
    ):
        response = client.post(
            "/api/answers", json=payload, headers={"Origin": "http://testserver"}
        )
        assert response.status_code == code
        assert words in response.json()["detail"]
    with Session(engine) as db:
        assert db.query(AnswerLog).count() == 0
