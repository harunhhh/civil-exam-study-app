"""大分類が空（未分類・要確認）の問題でも、各 API が壊れずに動くことを確かめる。

分類が未確認・要確認の問題も出題する決まり（2026-10-13）。
画面は分野名を文字列で受け取るので、大分類が空なら「未分類」を返す。
"""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import insert, select

from app.core.config import settings
from app.core.passwords import hash_password
from app.db.session import get_engine
from app.main import app
from app.models import AnswerLog, Blank, Field, Question, User
from app.services.database import UNCLASSIFIED_FIELD

ORIGIN = "http://testserver"
PASSWORD = "test-password-1234"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(
        settings, "database_url", SecretStr(f"sqlite:///{(tmp_path / 'u.db').as_posix()}")
    )
    command.upgrade(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")), "head")
    now = datetime.now(UTC)
    password_hash = hash_password(PASSWORD)
    with get_engine().begin() as conn:
        conn.execute(
            insert(User),
            [
                {"user_id": 1, "login_id": "admin@example.com", "name": "管理",
                 "role": "admin", "password_hash": password_hash},
                {"user_id": 2, "login_id": "learner@example.com", "name": "学習",
                 "role": "learner", "password_hash": password_hash},
            ],
        )  # fmt: skip
        doboku = conn.scalar(select(Field.field_id).where(Field.name == "土工"))
        # 問題1は分類済み、問題2は大分類が空（要確認）
        for question_id, field_id, status in [(1, doboku, "checked"), (2, None, "needs_review")]:
            conn.execute(
                insert(Question).values(
                    question_id=question_id,
                    grade=2,
                    year=2023,
                    number=question_id,
                    field_id=field_id,
                    text="（ダミー）{{イ}}",
                    classification_status=status,
                )
            )
            conn.execute(
                insert(Blank).values(
                    blank_id=question_id, question_id=question_id, label="イ", correct_answer="答え"
                )
            )
            conn.execute(
                insert(AnswerLog).values(
                    user_id=2, blank_id=question_id, answer="答え", is_correct=True, answered_at=now
                )
            )
    yield TestClient(app)
    get_engine().dispose()
    get_engine.cache_clear()


def login(client: TestClient, email: str) -> None:
    response = client.post(
        "/api/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 200


def test_unclassified_question_is_served_in_quiz(client: TestClient) -> None:
    login(client, "learner@example.com")
    response = client.post(
        "/api/quiz-sessions", json={"grade": 2, "count": 10}, headers={"Origin": ORIGIN}
    )
    assert response.status_code == 200
    fields = {q["question_id"]: q["field"] for q in response.json()["questions"]}
    assert fields == {1: "土工", 2: UNCLASSIFIED_FIELD}


def test_filter_options_do_not_list_unclassified(client: TestClient) -> None:
    login(client, "learner@example.com")
    response = client.get("/api/filters", params={"grade": 2})
    assert response.status_code == 200
    assert response.json()["fields"] == ["土工"]
    assert response.json()["years"] == [2023]


def test_admin_question_detail_of_unclassified(client: TestClient) -> None:
    login(client, "admin@example.com")
    response = client.get("/api/admin/questions/2")
    assert response.status_code == 200
    assert response.json()["field_id"] is None
    assert response.json()["field"] == UNCLASSIFIED_FIELD


def test_progress_counts_unclassified_answers(client: TestClient) -> None:
    login(client, "learner@example.com")
    progress = client.get("/api/me/progress").json()
    rows = {row["field"]: row["answered_count"] for row in progress["fields"]}
    assert rows["土工"] == 1
    assert rows[UNCLASSIFIED_FIELD] == 1
    assert progress["answered_count"] == 2  # 合計にも入る


def test_answer_history_and_grades_include_unclassified(client: TestClient) -> None:
    login(client, "learner@example.com")
    history = client.get("/api/me/answers").json()["items"]
    assert sorted(item["field"] for item in history) == sorted(["土工", UNCLASSIFIED_FIELD])

    login(client, "admin@example.com")
    records = client.get("/api/admin/grades/records").json()["records"]
    assert UNCLASSIFIED_FIELD in {record["field"] for record in records}
