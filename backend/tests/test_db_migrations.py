"""取り込んだ初期マイグレーションとモデル・削除制約を実SQLiteで検証する。"""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from pydantic import SecretStr
from sqlalchemy import delete, inspect, select, text
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.db.session import get_engine
from app.models import AnswerLog, Blank, Explanation, Field, Question, Report, User

TABLES = {
    "mock_question_feedback",
    "announcement_first_exam_questions",
    "announcement_recipients",
    "announcement_learning_runs",
    "question_marks",
    "users",
    "study_goals",
    "study_period_changes",
    "study_periods",
    "fields",
    "questions",
    "question_revisions",
    "blanks",
    "choices",
    "alt_answers",
    "explanations",
    "answer_logs",
    "exam_dates",
    "reports",
    "sessions",
    "learning_sessions",
    "subfields",
    "sub_questions",
    "key_points",
    "question_images",
    "blank_images",
    "user_exam_dates",
    "announcements",
    "announcement_questions",
    "announcement_mock_exams",
    "announcement_checks",
    "announcement_reviewers",
    "announcement_answer_assignments",
    "mock_exams",
    "mock_exam_questions",
    "mock_exam_reviewers",
    "mock_exam_sections",
    "mock_exam_items",
    "mock_exam_attempts",
    "app_settings",
    "experience_formats",
    "experience_answers",
    "peer_reviews",
    "first_exam_questions",
    "first_exam_question_images",
    "first_exam_choice_images",
    "first_exam_explanation_images",
    "first_exam_answer_logs",
}


@pytest.fixture
def migrated_database(monkeypatch, tmp_path):
    db_file = tmp_path / "migrations.db"
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "head")
    engine = get_engine()
    yield engine, config
    engine.dispose()
    get_engine.cache_clear()


def test_upgrade_matches_models_and_can_be_repeated(migrated_database) -> None:
    engine, config = migrated_database
    assert set(inspect(engine).get_table_names()) == TABLES | {"alembic_version"}
    with engine.connect() as connection:
        assert connection.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
        assert connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one() == (
            ScriptDirectory.from_config(config).get_current_head()
        )
    command.check(config)
    command.upgrade(config, "head")
    assert set(inspect(engine).get_table_names()) == TABLES | {"alembic_version"}


def test_migrated_foreign_keys_restrict_cascade_and_preserve_explanations(
    migrated_database,
) -> None:
    engine, _ = migrated_database
    now = datetime.now(UTC)
    with engine.begin() as connection:
        connection.execute(
            User.__table__.insert().values(
                user_id=1,
                login_id="fictional@example.co.jp",
                name="架空ユーザ",
                role="learner",
                password_hash="not-a-login-hash",
            )
        )
        connection.execute(
            Field.__table__.insert().values(
                # 1〜8 はマイグレーションで入る大分類が使うので、ぶつからない番号にする
                field_id=100,
                name="架空分野",
                display_order=1,
            )
        )
        connection.execute(
            Question.__table__.insert().values(
                question_id=1,
                grade=2,
                year=2023,
                number=1,
                field_id=100,
                text="架空の{{イ}}",
            )
        )
        connection.execute(
            Blank.__table__.insert().values(
                blank_id=1,
                question_id=1,
                label="イ",
                correct_answer="架空の正答",
            )
        )
        connection.execute(
            Explanation.__table__.insert().values(
                explanation_id=1,
                blank_id=1,
                body="架空の解説",
                updated_by=1,
                updated_at=now,
            )
        )
        connection.execute(
            Report.__table__.insert().values(
                report_id=1,
                user_id=1,
                question_id=1,
                content="架空の報告",
                reported_at=now,
            )
        )
        connection.execute(
            AnswerLog.__table__.insert().values(
                answer_log_id=1,
                user_id=1,
                blank_id=1,
                answer="",
                is_correct=False,
                answered_at=now,
            )
        )

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(delete(Field).where(Field.field_id == 100))
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            Blank.__table__.insert().values(
                blank_id=2,
                question_id=999,
                label="ロ",
                correct_answer="架空",
            )
        )

    with engine.begin() as connection:
        connection.execute(delete(User).where(User.user_id == 1))
        assert connection.execute(select(AnswerLog.answer_log_id)).all() == []
        assert connection.execute(select(Explanation.updated_by)).scalar_one() is None
        assert connection.execute(select(Explanation.body)).scalar_one() == "架空の解説"
        assert connection.execute(select(Report.user_id)).scalar_one() is None

        connection.execute(delete(Question).where(Question.question_id == 1))
        assert connection.execute(select(Blank.blank_id)).all() == []
        assert connection.execute(select(Explanation.explanation_id)).all() == []
        assert connection.execute(select(Report.report_id)).all() == []


def test_downgrade_and_upgrade_disposable_database(migrated_database) -> None:
    engine, config = migrated_database
    command.downgrade(config, "base")
    assert set(inspect(engine).get_table_names()) == {"alembic_version"}
    command.upgrade(config, "head")
    command.check(config)


def test_study_goal_upgrade_preserves_existing_rows(migrated_database):
    engine, config = migrated_database
    command.downgrade(config, "a7c3d9e1f205")
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (user_id, login_id, name, role, password_hash) "
                "VALUES (987, 'goal-migration@example.com', '架空', 'learner', 'not-a-login-hash')"
            )
        )
        before = connection.execute(
            text("SELECT user_id, login_id, name, role FROM users WHERE user_id=987")
        ).one()
    command.upgrade(config, "head")
    with engine.connect() as connection:
        assert (
            connection.execute(
                text("SELECT user_id, login_id, name, role FROM users WHERE user_id=987")
            ).one()
            == before
        )
        assert connection.execute(text("SELECT count(*) FROM study_goals")).scalar_one() == 0
        assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
    command.check(config)
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO study_goals (user_id, goal) VALUES (987, '復習する')"))
    with pytest.raises(RuntimeError, match="保存済みの中間目標"):
        command.downgrade(config, "a7c3d9e1f205")
    with engine.connect() as connection:
        assert (
            connection.execute(text("SELECT goal FROM study_goals WHERE user_id=987")).scalar_one()
            == "復習する"
        )


def test_image_scope_upgrade_preserves_legacy_and_blocks_lossy_downgrade(migrated_database):
    engine, config = migrated_database
    command.downgrade(config, "c8f2a6d4e901")
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO questions (question_id, grade, year, number, text, version, question_type, classification_status) VALUES (101, 2, 2026, 99, '架空問題', 1, 'short_answer', 'unchecked')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO question_images (question_id, image_path, label) VALUES (101, 'images/legacy.png', '旧図')"
            )
        )
    command.upgrade(config, "head")
    with engine.begin() as connection:
        assert connection.execute(
            text("SELECT image_path, sub_question_number FROM question_images")
        ).all() == [("images/legacy.png", 0)]
        connection.execute(
            text(
                "INSERT INTO question_images (question_id, image_path, sub_question_number) VALUES (101, 'images/legacy.png', 1)"
            )
        )
        assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
    with pytest.raises(RuntimeError, match="小問に保存済み"):
        command.downgrade(config, "c8f2a6d4e901")
    with engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM question_images")).scalar_one() == 2


def test_alternative_image_upgrade_retains_legacy_and_blocks_lossy_downgrade(migrated_database):
    engine, config = migrated_database
    command.downgrade(config, "d9a3b7e5f012")
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO questions (question_id, grade, year, number, text, version, question_type, classification_status) VALUES (202, 2, 2026, 99, '架空問題', 1, 'short_answer', 'unchecked')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO blanks (blank_id, question_id, label, correct_answer, archived) VALUES (202, 202, '解答', '', 0)"
            )
        )
        connection.execute(
            text(
                "INSERT INTO blank_images (blank_id, image_path, label) VALUES (202, 'images/legacy.png', '旧図')"
            )
        )
    command.upgrade(config, "head")
    with engine.begin() as connection:
        assert connection.execute(text("SELECT image_path, purpose FROM blank_images")).all() == [
            ("images/legacy.png", "explanation")
        ]
        connection.execute(
            text(
                "INSERT INTO blank_images (blank_id, image_path, label, purpose) VALUES (202, 'images/legacy.png', '旧図', 'alternative')"
            )
        )
        assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
    with pytest.raises(RuntimeError, match="保存済みの別解画像"):
        command.downgrade(config, "d9a3b7e5f012")
    with engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM blank_images")).scalar_one() == 2


def test_learning_upgrade_preserves_old_tables_and_blocks_lossy_downgrade(migrated_database):
    engine, config = migrated_database
    command.downgrade(config, "e0b4c8f6a123")
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (user_id, login_id, name, role, password_hash) "
                "VALUES (987, 'resume-migration@example.com', '架空', 'learner', 'not-a-login-hash')"
            )
        )
        before_users = connection.execute(
            text("SELECT user_id, login_id, name, role FROM users WHERE user_id=987")
        ).one()
    command.upgrade(config, "head")
    command.check(config)
    with engine.begin() as connection:
        after_users = connection.execute(
            text("SELECT user_id, login_id, name, role FROM users WHERE user_id=987")
        ).one()
        assert after_users == before_users
        assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
        connection.execute(
            text(
                "INSERT INTO learning_sessions (session_id, user_id, grade, state, fingerprints, version, updated_at) "
                "VALUES ('fictional', 987, 2, '{}', '{}', 1, '2026-10-20')"
            )
        )
    with pytest.raises(RuntimeError, match="保存済みの学習"):
        command.downgrade(config, "e0b4c8f6a123")
    with engine.connect() as connection:
        assert connection.execute(text("SELECT count(*) FROM learning_sessions")).scalar_one() == 1
