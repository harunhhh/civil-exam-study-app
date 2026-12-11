"""小分類・未分類での絞り込み（問題選び・出題・問題閲覧・解答履歴・成績）のテスト。すべて架空データ。"""

from datetime import UTC, datetime
from pathlib import Path
from random import Random

import pytest
from pydantic import SecretStr
from sqlalchemy.dialects import sqlite
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.quiz import DatabaseQuestionRepository
from app.db.session import get_engine
from app.models import Field, FirstExamAnswerLog, FirstExamQuestion, Subfield, User
from app.schemas.quiz import QuizRequest
from app.services.first_exam_mock_sources import source_listing
from app.services.progress import grade_records, learner_answers
from app.services.question_browser import browse
from app.services.questions import question_listing
from app.services.quiz import build_filters, build_quiz


@pytest.fixture
def db(tmp_path, monkeypatch):
    from alembic import command
    from alembic.config import Config

    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    db_file = tmp_path / "subfield_filters.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    command.upgrade(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")), "head")
    with Session(get_engine()) as session:
        session.add(
            User(
                user_id=901,
                login_id="learner@example.com",
                name="受験者",
                role="learner",
                password_hash="dummy",
            )
        )
        session.add(Field(field_id=901, name="テスト土工", display_order=901))
        session.flush()
        session.add_all(
            [
                Subfield(
                    subfield_id=901, field_id=901, theme="テスト土工", name="盛土", display_order=1
                ),
                Subfield(
                    subfield_id=902, field_id=901, theme="テスト土工", name="切土", display_order=2
                ),
            ]
        )
        session.flush()
        for number, (field_id, subfield_id) in enumerate(
            [(901, 901), (901, 902), (901, None), (None, None)], start=1
        ):
            session.add(
                FirstExamQuestion(
                    id=number,
                    grade=2,
                    year=2024,
                    period="前期",
                    number=number,
                    field_id=field_id,
                    subfield_id=subfield_id,
                    text=f"問題{number}",
                    choice_1="ア",
                    choice_2="イ",
                    choice_3="ウ",
                    choice_4="エ",
                    correct_choice=1,
                )
            )
        session.flush()
        answered = datetime.now(UTC)
        for question_id in (1, 2):
            session.add(
                FirstExamAnswerLog(
                    user_id=901,
                    question_id=question_id,
                    selected_choice=1,
                    is_correct=True,
                    answered_at=answered,
                )
            )
        session.commit()
        yield session
    get_engine().dispose()
    get_engine.cache_clear()


def numbers(rows):
    return sorted(row["number"] for row in rows)


def test_first_sources_filter_by_subfield_and_unclassified(db):
    assert numbers(source_listing(db, 1, field_id=901, subfield_id=901)["items"]) == [1]
    # 大分類の中で小分類が決まっていない問題
    assert numbers(source_listing(db, 1, field_id=901, no_subfield=True)["items"]) == [3]
    # 大分類が決まっていない問題
    assert numbers(source_listing(db, 1, no_field=True)["items"]) == [4]
    # 条件を付けないときは今までどおり全部
    assert numbers(source_listing(db, 1)["items"]) == [1, 2, 3, 4]


def test_second_listing_adds_unclassified_conditions():
    def sql(**options):
        statement = question_listing(None, None, None, None, False, **options)
        return str(statement.compile(dialect=sqlite.dialect()))

    assert "questions.field_id IS NULL" in sql(no_field=True)
    assert "questions.subfield_id IS NULL" in sql(no_subfield=True)
    assert "questions.subfield_id = " in sql(subfield_id=2)
    plain = sql()
    assert "questions.field_id IS NULL" not in plain
    assert "questions.subfield_id IS NULL" not in plain


def test_first_quiz_filters_and_samples_by_subfield(db):
    repo = DatabaseQuestionRepository(db)
    filters = build_filters(repo, 2, exam_type="first")
    assert [(item.subfield_id, item.field, item.name) for item in filters.subfields] == [
        (901, "テスト土工", "盛土"),
        (902, "テスト土工", "切土"),
    ]
    payload = QuizRequest(
        grade=2,
        mode="random",
        fields=["テスト土工"],
        subfield_ids=[902],
        count=10,
        exam_type="first",
    )
    session = build_quiz(payload, repo, rng=Random(0), user_id=901)
    assert [question.number for question in session.questions] == [2]


def test_browse_filters_by_subfield(db):
    result = browse(db, 901, 2, None, "テスト土工", 1, 20, exam_type="first", subfield_id=901)
    assert result["total"] == 1
    assert result["items"][0]["question"]["number"] == 1
    assert browse(db, 901, 2, None, "テスト土工", 1, 20, exam_type="first")["total"] == 3


def test_answer_history_and_grade_records_include_subfield(db):
    history = learner_answers(db, 901, 1, 20, own=True, exam_type="first")
    assert sorted(item["subfield"] for item in history["items"]) == ["切土", "盛土"]
    records = grade_records(db, exam_type="first")["records"]
    assert sorted((row["field"], row["subfield"]) for row in records) == [
        ("テスト土工", "切土"),
        ("テスト土工", "盛土"),
    ]


def test_learning_start_passes_subfield_to_quiz(monkeypatch):
    from fastapi import HTTPException

    from app.schemas.learning_session import LearningStart
    from app.services import learning_sessions

    captured = []

    def sample(self, request, rng, user_id):
        captured.append(request)
        return []

    monkeypatch.setattr(DatabaseQuestionRepository, "sample_candidates", sample)
    start = LearningStart(grade=2, mode="field", field="土工", subfieldId=5, examType="first")
    with pytest.raises(HTTPException):
        learning_sessions.start_learning(None, 1, start)
    assert captured[0].fields == ["土工"]
    assert captured[0].subfield_ids == [5]
    # 分野別以外では小分類を使わない
    captured.clear()
    with pytest.raises(HTTPException):
        learning_sessions.start_learning(None, 1, LearningStart(grade=2, mode="random"))
    assert captured[0].subfield_ids == []
