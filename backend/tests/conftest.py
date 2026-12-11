"""APIと実SQLiteの統合テスト。すべて開発者作成の架空データ。"""

import pytest
from argon2 import PasswordHasher
from fastapi.encoders import jsonable_encoder
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core import passwords
from app.core.config import settings
from app.core.passwords import hash_password
from app.db.base import Base
from app.db.session import get_db
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.main import create_app
from app.models import User
from app.schemas.questions import QuestionInput
from app.services.auth import clear_unknown_failures
from app.services.questions import save_question
from scripts import backup_bundle

# Argon2's recommended settings take ~50ms per hash/verify, and the suite logs in hundreds of
# times. Tests only need a valid Argon2 hash, so use the cheapest settings here (the app keeps
# its own settings).
passwords._password_hasher = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)


@pytest.hookimpl(tryfirst=True)
def pytest_cmdline_main(config):
    # Run the whole suite in parallel when no paths are given (`pytest -q`). Picking files or
    # tests stays serial, and an explicit `-n` (e.g. `-n 0`) always wins.
    if hasattr(config, "workerinput") or getattr(config.option, "numprocesses", 0) is not None:
        return
    if config.args_source == pytest.Config.ArgsSource.TESTPATHS:
        config.option.numprocesses = "auto"


@pytest.fixture(autouse=True)
def registration_domains(monkeypatch):
    # User-creation tests must not depend on the developer's private .env.
    monkeypatch.setattr(settings, "registration_allowed_domains", ["example.com"])


@pytest.fixture(autouse=True)
def backup_program_root(tmp_path_factory, monkeypatch):
    # Backup tests must not copy the real repository (or the developer's extra dirs) as program files.
    empty = tmp_path_factory.mktemp("program-root")
    monkeypatch.setattr(backup_bundle, "app_root", lambda: empty)
    monkeypatch.setattr(settings, "backup_extra_dirs", [])


@pytest.fixture(autouse=True)
def unknown_login_failures():
    # Failed logins for unregistered emails are kept in memory; don't carry them between tests.
    clear_unknown_failures()
    yield
    clear_unknown_failures()


@pytest.fixture(scope="session")
def test_password_hash():
    return hash_password("dummy-password!")


@pytest.fixture
def database_api(test_password_hash):
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add_all(
            [
                User(
                    user_id=1,
                    login_id="admin@example.com",
                    name="架空管理者",
                    role="admin",
                    password_hash=test_password_hash,
                ),
                User(
                    user_id=2,
                    login_id="learner@example.com",
                    name="架空学習者",
                    role="learner",
                    password_hash=test_password_hash,
                ),
            ]
        )
        db.commit()
    app = create_app()

    def test_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    with TestClient(app) as client:
        yield client, engine
    engine.dispose()


def login_as(client, role="admin"):
    response = client.post(
        "/api/auth/login",
        json={"email": f"{role}@example.com", "password": "dummy-password!"},
        headers={"Origin": "http://testserver"},
    )
    assert response.status_code == 200, response.text
    return response


def create_test_question(client, payload: dict) -> dict:
    """問題を1問作る。画面の取り込み（import-workspace）と同じ save_question を直接呼ぶ。

    結果は API と同じ JSON の形で返す。入力の誤りは ValidationError・HTTPException になる。
    """
    return _with_db(client, lambda db: save_question(db, QuestionInput(**payload)))


FEEDBACK_DELIVERIES = "/api/peer-reviews/feedback-deliveries"


def own_feedback(client) -> list[dict]:
    """本人に届いた採点結果を、画面と同じ送信単位の API から1件ずつ並べて返す。"""
    items, page = [], 1
    while True:
        listing = client.get(f"{FEEDBACK_DELIVERIES}?page={page}").json()
        for delivery in listing["items"]:
            detail = client.get(f"{FEEDBACK_DELIVERIES}/{delivery['delivery_id']}").json()
            items += [{**item, "delivery_id": delivery["delivery_id"]} for item in detail["items"]]
        if page * 20 >= listing["total"]:
            return items
        page += 1


def feedback_counts(client) -> dict:
    """本人に届いた採点結果の件数と、そのうち未確認の件数（1問ずつ数える）。"""
    items = own_feedback(client)
    return {"total": len(items), "unread_count": sum(item["unread"] for item in items)}


def confirm_delivery(client, delivery_id: str, items: list[dict]):
    """画面の「確認しました」と同じく、1回の送信のぶんをまとめて確認する。"""
    body = {
        "items": [
            {
                "kind": item["feedback_kind"],
                "id": item["feedback_id"],
                "expected_reviewed_at": item["reviewed_at"],
            }
            for item in items
        ]
    }
    return client.post(
        f"{FEEDBACK_DELIVERIES}/{delivery_id}/seen",
        json=body,
        headers={"Origin": "http://testserver"},
    )


def confirm_feedback_of(client, item: dict):
    """item を含む送信を、今の内容でまとめて確認する。"""
    delivery = [row for row in own_feedback(client) if row["delivery_id"] == item["delivery_id"]]
    return confirm_delivery(client, item["delivery_id"], delivery)


def _with_db(client, read):
    session = client.app.dependency_overrides[get_db]()
    db = next(session)
    try:
        return jsonable_encoder(read(db))
    finally:
        session.close()


def own_experience_answer(client, answer_id: int, user_id: int = 2) -> dict:
    """学習者が保存した経験記述を1件読む（DB から直接。画面は保存の結果を使う）。"""
    from app.services.experience import get_own_answer

    return _with_db(client, lambda db: get_own_answer(db, user_id, answer_id))


def own_experience_answers(client, user_id: int = 2) -> dict:
    """学習者が保存した経験記述の一覧（DB から直接）。"""
    from app.services.experience import answer_rows

    return _with_db(client, lambda db: answer_rows(db, user_id, 1, 100))
