"""デモ用サンプルデータのテスト。一時フォルダの SQLite を使い、本物の DB には触れない。"""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_engine
from app.main import app
from app.models import AnswerLog, Blank, Choice, Explanation, Question, SubQuestion, User
from scripts import seed_demo

ORIGIN = "http://testserver"


@pytest.fixture
def demo_db(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    db_file = tmp_path / "demo.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    assert seed_demo.main([]) == 0
    yield get_engine()
    get_engine().dispose()
    get_engine.cache_clear()


def count(engine, model, *where) -> int:
    with Session(engine) as db:
        return db.scalar(select(func.count()).select_from(model).where(*where))


def login(client: TestClient, email: str):
    return client.post(
        "/api/auth/login",
        json={"email": email, "password": seed_demo.DEMO_PASSWORD},
        headers={"Origin": ORIGIN},
    )


def test_seed_fills_every_demo_table(demo_db) -> None:
    assert count(demo_db, User) == len(seed_demo.USERS)
    assert count(demo_db, Question) == len(seed_demo.QUESTIONS)
    assert count(demo_db, Question, Question.deleted_at.is_(None)) == len(seed_demo.QUESTIONS) - 1
    assert count(demo_db, SubQuestion) == sum(len(q.subs) for q in seed_demo.QUESTIONS)
    assert count(demo_db, Blank) == sum(len(s.blanks) for q in seed_demo.QUESTIONS for s in q.subs)
    # 空欄はすべて、どれかの小問に属する
    assert count(demo_db, Blank, Blank.sub_question_id.is_(None)) == 0
    assert count(demo_db, Choice) > 0
    assert count(demo_db, AnswerLog, AnswerLog.is_correct.is_(False)) > 0  # 復習の確認用
    # 解説は履歴を残す設計。1つの空欄に2版ある
    with Session(demo_db) as db:
        versions = db.scalars(
            select(func.count()).select_from(Explanation).group_by(Explanation.blank_id)
        ).all()
    assert max(versions) == 2


def test_all_question_text_is_dummy(demo_db) -> None:
    # 本物の過去問が混ざらないよう、問題文はすべて「（ダミー）」で始める
    with Session(demo_db) as db:
        texts = db.scalars(select(Question.text)).all() + db.scalars(select(SubQuestion.text)).all()
    assert all(t.startswith("（ダミー）") for t in texts)


def test_existing_quiz_filters_api_still_works(demo_db) -> None:
    # 分類・小問を足しても、今ある出題条件の API が動くこと
    client = TestClient(app)
    assert login(client, "learner1@example.com").status_code == 200
    response = client.get("/api/filters")
    assert response.status_code == 200
    assert "土工" in response.json()["fields"]


def test_demo_users_can_log_in(demo_db) -> None:
    client = TestClient(app)
    response = login(client, "admin@example.com")
    assert response.status_code == 200
    assert client.get("/api/auth/me").json()["role"] == "admin"
    assert login(TestClient(app), "learner1@example.com").status_code == 200


def test_deleted_demo_user_cannot_log_in(demo_db) -> None:
    # 正しいパスワードでも入れず、削除されたことを伝える
    response = login(TestClient(app), "deleted@example.com")
    assert response.status_code == 403
    assert "削除されています" in response.json()["detail"]
    assert "shikaku_session" not in response.cookies


def test_production_refuses_before_touching_database(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    db_file = tmp_path / "production.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    monkeypatch.setattr(settings, "environment", "production")
    assert seed_demo.main([]) == 1
    # DB の形の更新もしないので、ファイルも作られない
    assert not db_file.exists()
    assert "サンプルデータを入れません" in capsys.readouterr().err


def test_password_is_not_printed(demo_db, capsys: pytest.CaptureFixture[str]) -> None:
    # demo_db の中で1回目の main が動いている。その出力にパスワードが無いこと
    assert seed_demo.DEMO_PASSWORD not in capsys.readouterr().out


def test_second_run_does_not_add_data(demo_db) -> None:
    before = count(demo_db, User)
    assert seed_demo.main([]) == 1
    assert count(demo_db, User) == before
