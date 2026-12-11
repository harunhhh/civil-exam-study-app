"""抽選前の詳細読み込みを減らしても、従来の出題条件・抽選結果は変わらない。"""

from datetime import UTC, datetime
from random import Random

import pytest
from sqlalchemy.orm import Session
from test_quiz_database import add_dummy_questions

from app.db.quiz import DatabaseQuestionRepository
from app.models import AnswerLog, Blank, Question, Subfield
from app.schemas.quiz import QuizRequest
from app.services.quiz import build_quiz


class PreviousRepository:
    """従来の候補取得ルートを使うための比較用Repository。"""

    def __init__(self, repository):
        self.find_candidates = repository.find_candidates
        self.find_wrong_candidates = repository.find_wrong_candidates


def add_cases(engine):
    add_dummy_questions(engine)
    with Session(engine) as db:
        db.add(
            Subfield(subfield_id=1, field_id=1, theme="架空", name="架空小分類", display_order=1)
        )
        db.flush()
        db.get(Question, 1).subfield_id = 1
        db.add_all(
            [
                Question(
                    question_id=3,
                    grade=2,
                    year=2024,
                    number=2,
                    text="未分類{{イ}}",
                    question_type="correction",
                    classification_status="needs_review",
                ),
                Question(question_id=4, grade=2, year=2024, number=3, text="空欄なし"),
                Question(
                    question_id=5,
                    grade=2,
                    year=2024,
                    number=4,
                    text="削除済み{{イ}}",
                    deleted_at=datetime.now(UTC),
                ),
            ]
        )
        db.flush()
        db.add_all(
            [
                Blank(blank_id=3, question_id=3, label="イ", correct_answer="非公開"),
                Blank(blank_id=4, question_id=5, label="イ", correct_answer="削除"),
            ]
        )
        db.flush()
        db.add_all(
            [
                AnswerLog(
                    user_id=2,
                    blank_id=1,
                    answer="誤答",
                    is_correct=False,
                    answered_at=datetime.now(UTC),
                ),
                AnswerLog(
                    user_id=2,
                    blank_id=2,
                    answer="架空記入",
                    is_correct=True,
                    answered_at=datetime.now(UTC),
                ),
                AnswerLog(
                    user_id=1,
                    blank_id=3,
                    answer="他人の誤答",
                    is_correct=False,
                    answered_at=datetime.now(UTC),
                ),
            ]
        )
        db.commit()


@pytest.mark.parametrize(
    "conditions",
    [
        {"count": 1},
        {"count": 50},
        {"years": [2024]},
        {"fields": ["架空Z"]},
        {"subfield_ids": [1]},
        {"question_types": ["correction"]},
        {"mode": "wrong_only"},
        {"mode": "wrong_only", "years": [2024]},
        {"mode": "year_order"},
        {"mode": "year_order", "subfield_ids": [1]},
        {"mode": "year_order", "question_types": ["correction"]},
        {"fields": ["存在しない分野"]},
    ],
)
def test_sample_first_matches_previous_quiz(database_api, conditions):
    _, engine = database_api
    add_cases(engine)
    payload = QuizRequest(grade=2, **conditions)
    with Session(engine) as db:
        repo = DatabaseQuestionRepository(db)
        for seed in range(5):
            before = build_quiz(payload, PreviousRepository(repo), Random(seed), user_id=2)
            after = build_quiz(payload, repo, Random(seed), user_id=2)
            assert after.model_dump() == before.model_dump()
            assert not {4, 5} & {q.question_id for q in after.questions}
            assert "correct_answer" not in after.model_dump_json()
            assert "alt_answers" not in after.model_dump_json()


def test_only_selected_details_are_loaded(database_api, monkeypatch):
    _, engine = database_api
    add_cases(engine)
    with Session(engine) as db:
        repo = DatabaseQuestionRepository(db)
        calls = []
        original = repo.find_candidates

        def details(grade, years, fields, question_ids=None):
            calls.append(question_ids)
            return original(grade, years, fields, question_ids)

        monkeypatch.setattr(repo, "find_candidates", details)
        result = build_quiz(QuizRequest(grade=2, count=1), repo, Random(1))
        assert calls == [[result.questions[0].question_id]]
