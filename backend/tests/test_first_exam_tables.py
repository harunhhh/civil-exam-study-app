"""一次試験用テーブル（first_exam_questions, first_exam_answer_logs）のテスト。"""

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.models import Field, User
from app.models.first_exam import FirstExamAnswerLog, FirstExamQuestion


@pytest.fixture
def memory_db():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add(Field(field_id=1, name="土木一般", display_order=1))
        db.add(
            User(
                user_id=1,
                login_id="tester@example.com",
                name="テストユーザ",
                role="learner",
                password_hash="dummy",
            )
        )
        db.commit()
    with Session(engine) as db:
        yield db
    engine.dispose()


def test_create_first_exam_question(memory_db):
    """一次試験の問題を正常に登録・取得できる。"""
    q = FirstExamQuestion(
        grade=2,
        year=2016,
        period="",
        number=1,
        exam_section="選択問題(1)",
        field_id=1,
        text="土質調査に関する試験方法はどれか。",
        choice_1="標準貫入試験",
        choice_2="土の圧密試験",
        choice_3="一軸圧縮試験",
        choice_4="液性限界試験",
        correct_choice=1,
        explanation="標準貫入試験は原位置試験です。",
    )
    memory_db.add(q)
    memory_db.commit()

    saved = memory_db.scalar(select(FirstExamQuestion).where(FirstExamQuestion.number == 1))
    assert saved is not None
    assert saved.grade == 2
    assert saved.year == 2016
    assert saved.correct_choice == 1
    assert saved.choice_1 == "標準貫入試験"


def test_first_exam_question_unique_constraint(memory_db):
    """同一の grade, year, period, number は重複登録できない。"""
    q1 = FirstExamQuestion(
        grade=2,
        year=2016,
        period="",
        number=1,
        text="問1",
        choice_1="A",
        choice_2="B",
        choice_3="C",
        choice_4="D",
        correct_choice=1,
    )
    memory_db.add(q1)
    memory_db.commit()

    q2 = FirstExamQuestion(
        grade=2,
        year=2016,
        period="",
        number=1,
        text="問1重複",
        choice_1="A",
        choice_2="B",
        choice_3="C",
        choice_4="D",
        correct_choice=2,
    )
    memory_db.add(q2)
    with pytest.raises(IntegrityError):
        memory_db.commit()
    memory_db.rollback()


def test_first_exam_question_different_period(memory_db):
    """2級で前期・後期が異なる場合は同一番号でも共存できる。"""
    q_zenki = FirstExamQuestion(
        grade=2,
        year=2019,
        period="前期",
        number=1,
        text="前期問1",
        choice_1="A",
        choice_2="B",
        choice_3="C",
        choice_4="D",
        correct_choice=1,
    )
    q_kouki = FirstExamQuestion(
        grade=2,
        year=2019,
        period="後期",
        number=1,
        text="後期問1",
        choice_1="A",
        choice_2="B",
        choice_3="C",
        choice_4="D",
        correct_choice=2,
    )
    memory_db.add_all([q_zenki, q_kouki])
    memory_db.commit()

    results = memory_db.scalars(
        select(FirstExamQuestion).where(
            FirstExamQuestion.year == 2019, FirstExamQuestion.number == 1
        )
    ).all()
    assert len(results) == 2


def test_first_exam_answer_log(memory_db):
    """解答履歴を保存し、問題削除時にカスケード削除される。"""
    q = FirstExamQuestion(
        grade=1,
        year=2024,
        period="",
        number=1,
        text="問1",
        choice_1="A",
        choice_2="B",
        choice_3="C",
        choice_4="D",
        correct_choice=3,
    )
    memory_db.add(q)
    memory_db.commit()

    log = FirstExamAnswerLog(
        user_id=1,
        question_id=q.id,
        selected_choice=3,
        is_correct=True,
    )
    memory_db.add(log)
    memory_db.commit()

    saved_log = memory_db.scalar(select(FirstExamAnswerLog))
    assert saved_log is not None
    assert saved_log.is_correct is True

    # 問題削除でログもカスケード削除
    memory_db.delete(q)
    memory_db.commit()

    assert memory_db.scalar(select(FirstExamAnswerLog)) is None
