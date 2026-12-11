"""一次試験の出題・採点・履歴保存のテスト。"""

import pytest
from pydantic import SecretStr
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.quiz import DatabaseQuestionRepository
from app.db.session import get_engine
from app.models import Field, FirstExamAnswerLog, FirstExamQuestion, User
from app.schemas.answers import AnswerRequest, BlankAnswer
from app.schemas.quiz import QuizRequest
from app.services.answers import grade_answers
from app.services.quiz import build_filters, build_quiz


@pytest.fixture
def first_exam_db(tmp_path, monkeypatch):
    from pathlib import Path

    from alembic import command
    from alembic.config import Config

    db_file = tmp_path / "first_exam_quiz.db"
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_file.as_posix()}"))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "head")
    engine = get_engine()
    with Session(engine) as session:
        user = session.get(User, 1)
        if user is None:
            user = User(
                user_id=1,
                login_id="tester@example.com",
                name="受験者",
                role="learner",
                password_hash="dummy",
            )
            session.add(user)
        field = session.get(Field, 1)
        if field is None:
            field = Field(field_id=1, name="施工計画", display_order=1)
            session.add(field)
        session.commit()

        q1 = FirstExamQuestion(
            grade=2,
            year=2024,
            period="前期",
            number=1,
            exam_section="問題A",
            field_id=field.field_id,
            text="土工の盛土に関する次の記述のうち、最も適当なものはどれか。",
            choice_1="盛土材料は含水比が高いものが適している。",
            choice_2="締固め機械は土質に応じて選定する。",
            choice_3="敷均し厚さは厚いほど良い。",
            choice_4="盛土の法面勾配は垂直に近いほど良い。",
            correct_choice=2,
            explanation="締固め機械は土質や施工条件に応じて適切に選定します。",
        )
        q2 = FirstExamQuestion(
            grade=2,
            year=2024,
            period="前期",
            number=2,
            exam_section="問題A",
            field_id=field.field_id,
            text="コンクリートの打設に関する記述のうち、最も不適当なものはどれか。",
            choice_1="打重ね時間はできるだけ短くする。",
            choice_2="棒状バイブレータは垂直に挿入する。",
            choice_3="コールドジョイントの発生を防ぐ。",
            choice_4="一度に1メートルの厚さで打ち込む。",
            correct_choice=4,
            explanation="一度に打ち込む厚さは40〜50cm以下とします。",
        )
        session.add_all([q1, q2])
        session.commit()
    yield engine
    engine.dispose()
    get_engine.cache_clear()


def test_first_exam_filters(first_exam_db):
    with Session(first_exam_db) as session:
        repo = DatabaseQuestionRepository(session)
        filters = build_filters(repo, grade=2, exam_type="first")
        assert filters.grades == [2]
        assert filters.years == [2024]
        assert len(filters.fields) > 0


def test_first_exam_quiz_and_grading(first_exam_db):
    with Session(first_exam_db) as session:
        field = session.get(Field, 1)
        repo = DatabaseQuestionRepository(session)
        req = QuizRequest(
            grade=2,
            years=[2024],
            fields=[field.name],
            mode="random",
            count=10,
            exam_type="first",
        )
        quiz = build_quiz(req, repo, user_id=1)
        assert len(quiz.questions) == 2

        # number 1 の問題を見つける
        q1 = next(q for q in quiz.questions if q.number == 1)
        assert q1.exam_type == "first"
        assert q1.question_type == "choice"
        assert len(q1.blanks) == 1
        assert len(q1.blanks[0].choices) == 4
        assert q1.blanks[0].choices[0].startswith("1．")
        assert q1.blanks[0].choices[1].startswith("2．")

        # 正解（選択肢2）を回答
        ans_req_correct = AnswerRequest(
            question_id=q1.question_id,
            answers=[BlankAnswer(blank_id=q1.blanks[0].blank_id, answer="2")],
            exam_type="first",
        )
        res = grade_answers(session, user_id=1, payload=ans_req_correct)
        assert res.is_correct is True
        assert res.results[0].is_correct is True
        assert "締固め機械" in res.results[0].explanation

        # 履歴が保存されているか
        logs = session.query(FirstExamAnswerLog).filter_by(user_id=1).all()
        assert len(logs) == 1
        assert logs[0].is_correct is True
        assert logs[0].selected_choice == 2


def test_first_exam_wrong_only_mode(first_exam_db):
    with Session(first_exam_db) as session:
        repo = DatabaseQuestionRepository(session)
        # q1 を取得して不正解にする
        q1 = session.query(FirstExamQuestion).filter_by(number=1).first()
        ans_req_wrong = AnswerRequest(
            question_id=q1.id,
            answers=[BlankAnswer(blank_id=q1.id, answer="1")],
            exam_type="first",
        )
        res = grade_answers(session, user_id=1, payload=ans_req_wrong)
        assert res.is_correct is False
        assert res.results[0].is_correct is False

        # wrong_only で出題
        req = QuizRequest(
            grade=2,
            mode="wrong_only",
            count=10,
            exam_type="first",
        )
        quiz = build_quiz(req, repo, user_id=1)
        assert len(quiz.questions) == 1
        assert quiz.questions[0].question_id == q1.id


def test_first_exam_progress_and_browser(first_exam_db):
    from app.services.progress import (
        exam_date_grades,
        grade_records,
        learner_answers,
        learning_progresses,
    )
    from app.services.question_browser import browse

    with Session(first_exam_db) as session:
        q1 = session.query(FirstExamQuestion).filter_by(number=1).first()
        ans_req = AnswerRequest(
            question_id=q1.id,
            answers=[BlankAnswer(blank_id=q1.id, answer="2")],
            exam_type="first",
        )
        grade_answers(session, user_id=1, payload=ans_req)

        progs = learning_progresses(session, [1], exam_type="first")
        assert progs[1]["answered_count"] == 1
        assert progs[1]["correct_count"] == 1

        progs_all = learning_progresses(session, [1], exam_type="all")
        assert progs_all[1]["answered_count"] == 1
        assert progs_all[1]["correct_count"] == 1

        history = learner_answers(session, 1, 1, 20, own=True, exam_type="first")
        assert history["total"] == 1
        assert history["items"][0]["is_correct"] is True

        records = grade_records(session, exam_type="first")
        assert len(records["records"]) == 1

        records_all = grade_records(session, exam_type="all")
        assert len(records_all["records"]) == 1

        exam_dates = exam_date_grades(session, exam_type="all")
        assert "records" in exam_dates

        browsed = browse(session, 1, 2, None, None, 1, 20, exam_type="first")
        assert browsed["total"] == 2
        assert browsed["items"][0]["question"]["exam_type"] == "first"


def test_first_exam_period_filter(first_exam_db):
    from app.services.question_browser import browse

    with Session(first_exam_db) as session:
        field = session.get(Field, 1)
        qa = FirstExamQuestion(
            grade=1,
            year=2024,
            period="A",
            number=1,
            exam_section="必須問題",
            field_id=field.field_id,
            text="A問題1",
            choice_1="1",
            choice_2="2",
            choice_3="3",
            choice_4="4",
            correct_choice=1,
        )
        qb = FirstExamQuestion(
            grade=1,
            year=2024,
            period="B",
            number=1,
            exam_section="必須問題",
            field_id=field.field_id,
            text="B問題1",
            choice_1="1",
            choice_2="2",
            choice_3="3",
            choice_4="4",
            correct_choice=2,
        )
        session.add_all([qa, qb])
        session.commit()

        repo = DatabaseQuestionRepository(session)
        quiz_all = build_quiz(
            QuizRequest(grade=1, years=[2024], exam_type="first"), repo, user_id=1
        )
        assert len(quiz_all.questions) == 2

        quiz_a = build_quiz(
            QuizRequest(grade=1, years=[2024], exam_type="first", period="A"),
            repo,
            user_id=1,
        )
        assert len(quiz_a.questions) == 1
        assert quiz_a.questions[0].period == "A"

        quiz_b = build_quiz(
            QuizRequest(grade=1, years=[2024], exam_type="first", period="B"),
            repo,
            user_id=1,
        )
        assert len(quiz_b.questions) == 1
        assert quiz_b.questions[0].period == "B"

        browsed_a = browse(session, 1, 1, 2024, None, 1, 20, exam_type="first", period="A")
        assert browsed_a["total"] == 1
        assert browsed_a["items"][0]["question"]["period"] == "A"
