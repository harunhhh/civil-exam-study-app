"""完全削除スクリプトのテスト。一時フォルダの SQLite を使い、本物の DB には触れない。"""

from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import create_engine, func, insert, select
from sqlalchemy.engine import Engine

import app.models  # noqa: F401  全テーブルを Base.metadata に登録する
from app.db import database_url
from app.db.base import Base
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.models import (
    AnswerLog,
    Blank,
    BlankImage,
    Field,
    FirstExamQuestion,
    LoginSession,
    MockExam,
    MockExamAttempt,
    MockExamItem,
    MockExamSection,
    MockQuestionFeedback,
    Question,
    QuestionImage,
    User,
)
from app.models.first_exam import FirstExamExplanationImage
from scripts import purge_deleted
from scripts.purge_deleted import purge

NOW = datetime(2026, 10, 13, 9, 0, tzinfo=UTC)
OVER_A_YEAR = NOW - timedelta(days=366)
UNDER_A_YEAR = NOW - timedelta(days=364)


@pytest.fixture
def engine(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Engine:
    monkeypatch.setattr(database_url, "DATA_DIR", tmp_path)
    monkeypatch.setattr(purge_deleted, "DATA_DIR", tmp_path)
    engine = create_engine(f"sqlite:///{(tmp_path / 'test.db').as_posix()}")
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


def add_user(conn, user_id: int, deleted_at: datetime | None) -> None:
    conn.execute(
        insert(User).values(
            user_id=user_id,
            login_id=f"user{user_id}@example.com",
            name="ダミー",
            role="learner",
            password_hash="x",
            deleted_at=deleted_at,
        )
    )


def add_question(
    conn,
    question_id: int,
    deleted_at: datetime | None,
    image: str | None = None,
    answer_image: str | None = None,
):
    conn.execute(
        insert(Question).values(
            question_id=question_id,
            grade=2,
            year=2023,
            number=question_id,
            field_id=1,
            text="（ダミー）{{イ}}",
            deleted_at=deleted_at,
        )
    )
    conn.execute(
        insert(Blank).values(
            blank_id=question_id, question_id=question_id, label="イ", correct_answer="答え"
        )
    )
    if image:
        conn.execute(insert(QuestionImage).values(question_id=question_id, image_path=image))
    if answer_image:
        conn.execute(insert(BlankImage).values(blank_id=question_id, image_path=answer_image))


def count(engine: Engine, model) -> int:
    with engine.connect() as conn:
        return conn.scalar(select(func.count()).select_from(model))


def test_purges_only_users_deleted_over_a_year_ago(engine: Engine) -> None:
    with engine.begin() as conn:
        conn.execute(insert(Field).values(field_id=1, name="ダミー分野", display_order=1))
        add_question(conn, 1, None)
        add_user(conn, 1, OVER_A_YEAR)  # 完全に削除される
        add_user(conn, 2, UNDER_A_YEAR)  # まだ復元できる期間
        add_user(conn, 3, None)  # 削除されていない
        for user_id in (1, 2, 3):
            conn.execute(
                insert(AnswerLog).values(
                    user_id=user_id, blank_id=1, answer="答え", is_correct=True, answered_at=NOW
                )
            )

    result = purge(engine, NOW)

    assert result.users == 1
    with engine.connect() as conn:
        assert conn.scalars(select(User.user_id).order_by(User.user_id)).all() == [2, 3]
        # 完全に削除したユーザの解答履歴も CASCADE で消える
        assert conn.scalars(select(AnswerLog.user_id).order_by(AnswerLog.user_id)).all() == [2, 3]


def test_purges_old_questions_with_children_and_image(engine: Engine, tmp_path: Path) -> None:
    image = tmp_path / "images" / "q1.png"
    image.parent.mkdir()
    image.write_bytes(b"dummy")
    with engine.begin() as conn:
        conn.execute(insert(Field).values(field_id=1, name="ダミー分野", display_order=1))
        add_question(conn, 1, OVER_A_YEAR, image="images/q1.png")
        add_question(conn, 2, UNDER_A_YEAR)

    result = purge(engine, NOW)

    assert (result.questions, result.image_files) == (1, 1)
    assert not image.exists()
    with engine.connect() as conn:
        assert conn.scalars(select(Question.question_id)).all() == [2]
        assert conn.scalars(select(Blank.question_id)).all() == [2]
        assert conn.scalars(select(QuestionImage.question_id)).all() == []


def test_purges_question_and_answer_images_but_keeps_shared_file(
    engine: Engine, tmp_path: Path
) -> None:
    folder = tmp_path / "images"
    folder.mkdir()
    for name in ("q1.png", "a1.png", "shared.png"):
        (folder / name).write_bytes(b"dummy")
    with engine.begin() as conn:
        conn.execute(insert(Field).values(field_id=1, name="ダミー分野", display_order=1))
        add_question(conn, 1, OVER_A_YEAR, image="images/q1.png", answer_image="images/a1.png")
        conn.execute(insert(QuestionImage).values(question_id=1, image_path="images/shared.png"))
        # 残る問題も同じファイルを使っている
        add_question(conn, 2, UNDER_A_YEAR, answer_image="images/shared.png")

    assert purge(engine, NOW, dry_run=True).image_files == 3
    result = purge(engine, NOW)

    assert (result.questions, result.image_files) == (1, 2)
    assert not (folder / "q1.png").exists()
    assert not (folder / "a1.png").exists()
    assert (folder / "shared.png").exists()
    with engine.connect() as conn:
        assert conn.scalars(select(BlankImage.blank_id)).all() == [2]


def test_removes_only_expired_sessions(engine: Engine) -> None:
    with engine.begin() as conn:
        add_user(conn, 1, None)
        conn.execute(
            insert(LoginSession).values(
                token_digest="a" * 64, user_id=1, expires_at=NOW - timedelta(minutes=1)
            )
        )
        conn.execute(
            insert(LoginSession).values(
                token_digest="b" * 64, user_id=1, expires_at=NOW + timedelta(hours=1)
            )
        )

    assert purge(engine, NOW).expired_sessions == 1
    with engine.connect() as conn:
        assert conn.scalars(select(LoginSession.token_digest)).all() == ["b" * 64]


def test_dry_run_deletes_nothing(engine: Engine) -> None:
    with engine.begin() as conn:
        add_user(conn, 1, OVER_A_YEAR)

    result = purge(engine, NOW, dry_run=True)

    assert result.users == 1
    assert count(engine, User) == 1


def test_image_outside_data_dir_is_not_removed(engine: Engine, tmp_path: Path) -> None:
    outside = tmp_path.parent / f"{tmp_path.name}_outside.png"
    outside.write_bytes(b"dummy")
    with engine.begin() as conn:
        conn.execute(insert(Field).values(field_id=1, name="ダミー分野", display_order=1))
        add_question(conn, 1, OVER_A_YEAR, image=f"../{outside.name}")

    result = purge(engine, NOW)

    assert (result.questions, result.image_files) == (1, 0)
    assert outside.exists()
    outside.unlink()


def add_mock_exam(conn) -> None:
    conn.execute(
        insert(MockExam).values(
            mock_exam_id=1, title="ダミー模試", grade="2", created_at=NOW, updated_at=NOW
        )
    )
    conn.execute(
        insert(MockExamSection).values(
            mock_exam_id=1, section_key="main", time_limit_minutes=60, slot_count=1
        )
    )


def add_first_question(conn, question_id: int, deleted_at: datetime | None) -> None:
    conn.execute(
        insert(FirstExamQuestion).values(
            id=question_id,
            grade=2,
            year=2023,
            period="前期",
            number=question_id,
            text="（ダミー）",
            choice_1="a",
            choice_2="b",
            choice_3="c",
            choice_4="d",
            correct_choice=1,
            deleted_at=deleted_at,
        )
    )


def test_purges_user_with_mock_exam_attempt_and_feedback(engine: Engine) -> None:
    """受験記録（RESTRICT）がある人がいても、全体が失敗せずに消える。"""
    with engine.begin() as conn:
        add_user(conn, 1, OVER_A_YEAR)  # 模試を受けた人
        add_user(conn, 2, OVER_A_YEAR)  # 模試を受けていない人
        add_user(conn, 3, None)  # 残る人（受験記録も残る）
        add_mock_exam(conn)
        for user_id in (1, 3):
            conn.execute(
                insert(MockExamAttempt).values(
                    attempt_id=f"attempt-{user_id}",
                    mock_exam_id=1,
                    user_id=user_id,
                    section_key="main",
                    purpose="assigned",
                    state={},
                    answers={},
                    started_at=NOW,
                    expires_at=NOW,
                    version=1,
                )
            )
            conn.execute(
                insert(MockQuestionFeedback).values(
                    attempt_id=f"attempt-{user_id}",
                    unit_index=0,
                    reviewer_user_id=3,
                    content={},
                    reviewed_at=NOW,
                )
            )

    assert purge(engine, NOW, dry_run=True).mock_exam_attempts == 1
    result = purge(engine, NOW)

    assert (result.users, result.mock_exam_attempts) == (2, 1)
    with engine.connect() as conn:
        assert conn.scalars(select(User.user_id)).all() == [3]
        assert conn.scalars(select(MockExamAttempt.attempt_id)).all() == ["attempt-3"]
        assert conn.scalars(select(MockQuestionFeedback.attempt_id)).all() == ["attempt-3"]


def test_keeps_questions_used_by_mock_exam_and_purges_the_rest(engine: Engine) -> None:
    """模擬試験の出題設定（RESTRICT）に入っている問題は残し、ほかは消す。"""
    with engine.begin() as conn:
        conn.execute(insert(Field).values(field_id=1, name="ダミー分野", display_order=1))
        for question_id in (1, 2):  # 1 を模試で使っている
            add_question(conn, question_id, OVER_A_YEAR)
            add_first_question(conn, question_id, OVER_A_YEAR)
        add_user(conn, 1, OVER_A_YEAR)
        add_mock_exam(conn)
        conn.execute(
            insert(MockExamItem).values(
                mock_exam_id=1, section_key="main", order_num=1, question_id=1
            )
        )
        conn.execute(
            insert(MockExamItem).values(
                mock_exam_id=1, section_key="main", order_num=2, first_exam_question_id=1
            )
        )

    result = purge(engine, NOW)

    assert (result.questions, result.first_exam_questions, result.users) == (1, 1, 1)
    assert (result.kept_questions, result.kept_first_exam_questions) == (1, 1)
    with engine.connect() as conn:
        assert conn.scalars(select(Question.question_id)).all() == [1]
        assert conn.scalars(select(FirstExamQuestion.id)).all() == [1]
        assert conn.scalars(select(Blank.question_id)).all() == [1]


def test_keeps_file_shared_with_remaining_first_exam_explanation(
    engine: Engine, tmp_path: Path
) -> None:
    """残っている 1 次問題の解説が同じファイルを使っていれば、そのファイルは消さない。"""
    folder = tmp_path / "images"
    folder.mkdir()
    (folder / "shared.png").write_bytes(b"dummy")
    with engine.begin() as conn:
        for question_id, deleted_at in ((1, OVER_A_YEAR), (2, None)):
            add_first_question(conn, question_id, deleted_at)
            conn.execute(
                insert(FirstExamExplanationImage).values(
                    question_id=question_id, image_path="images/shared.png", display_order=0
                )
            )

    result = purge(engine, NOW)

    assert (result.first_exam_questions, result.image_files) == (1, 0)
    assert (folder / "shared.png").exists()
