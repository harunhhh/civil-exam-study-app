"""マイグレーションでテーブルを作り直しても、子テーブルのデータが CASCADE で消えないことを確かめる。

SQLite の batch モードはテーブルを作り直して古いテーブルを DROP する。外部キーが有効な接続で
動かすと、この DROP で CASCADE が動いて解答履歴などが消える（2026-10-13 に実際に起きた）。
"""

import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import func, insert, select, text

from app.core.config import settings
from app.db.session import get_engine
from app.models import AnswerLog, Blank, Explanation, Field, LoginSession, Question, User

NOW = datetime(2026, 10, 13, 9, 0, tzinfo=UTC)


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    db_file = tmp_path / "keep.db"
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "head")
    yield db_file, config
    get_engine().dispose()
    get_engine.cache_clear()


def add_sample_data() -> None:
    with get_engine().begin() as conn:
        conn.execute(
            insert(User).values(
                user_id=1,
                login_id="a@example.com",
                name="ダミー",
                role="learner",
                password_hash="x",
            )
        )
        conn.execute(insert(Field).values(field_id=100, name="ダミー分野", display_order=100))
        conn.execute(
            insert(Question).values(
                question_id=1, grade=2, year=2023, number=1, field_id=100, text="（ダミー）{{イ}}"
            )
        )
        conn.execute(
            insert(Blank).values(blank_id=1, question_id=1, label="イ", correct_answer="答え")
        )
        conn.execute(
            insert(AnswerLog).values(
                user_id=1, blank_id=1, answer="答え", is_correct=True, answered_at=NOW
            )
        )
        conn.execute(
            insert(Explanation).values(blank_id=1, body="ダミー", updated_by=1, updated_at=NOW)
        )
        conn.execute(insert(LoginSession).values(token_digest="a" * 64, user_id=1, expires_at=NOW))


def counts() -> dict[str, int]:
    with get_engine().connect() as conn:
        return {
            model.__tablename__: conn.scalar(select(func.count()).select_from(model))
            for model in (User, Question, Blank, AnswerLog, Explanation, LoginSession)
        }


def test_downgrade_and_upgrade_keep_child_rows(db) -> None:
    _, config = db
    add_sample_data()
    before = counts()

    # 分類・小問の追加前まで戻し、questions と blanks の再作成を確実に通す。
    # head は統合リビジョンになることがあり、相対指定では経路が曖昧になる。
    command.downgrade(config, "311f025a2c3d")
    get_engine().dispose()
    command.upgrade(config, "head")

    after = counts()
    assert after == before
    with get_engine().connect() as conn:
        assert conn.scalar(select(Explanation.updated_by)) == 1  # SET NULL も動いていない


def test_api_connection_still_enforces_foreign_keys(db) -> None:
    # マイグレーションのあとも、API の接続では外部キーが有効なまま
    with get_engine().connect() as conn:
        assert conn.execute(text("PRAGMA foreign_keys")).scalar_one() == 1


def test_orphan_rows_are_reported(db) -> None:
    db_file, config = db
    # 外部キーを無効にして、存在しないユーザへの解答履歴をわざと入れる
    raw = sqlite3.connect(db_file)
    raw.execute(
        "INSERT INTO answer_logs(user_id, blank_id, answer, is_correct, answered_at) "
        "VALUES (999, 999, 'x', 0, '2026-10-13 00:00:00')"
    )
    raw.commit()
    raw.close()

    with pytest.raises(RuntimeError, match="answer_logs"):
        command.upgrade(config, "head")
