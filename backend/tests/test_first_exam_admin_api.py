"""一次試験（4択問題）の管理者向けCRUD処理およびCSVインポートのユニットテスト。"""

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.models import User
from app.routers.first_exam_questions import (
    create_first_exam_question,
    delete_first_exam_question,
    extract_choices_and_alts,
    get_first_exam_question,
    parse_first_exam_csv_content,
    update_first_exam_question,
)
from app.schemas.answers import AnswerRequest, BlankAnswer
from app.schemas.auth import CurrentUser
from app.schemas.first_exam import FirstExamQuestionCreate, FirstExamQuestionUpdate
from app.services.answers import grade_first_exam_answer
from app.services.auth import require_admin


@pytest.fixture
def db_session():
    engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(
            User(
                user_id=1,
                login_id="tester@example.com",
                name="受験者",
                role="learner",
                password_hash="dummy",
            )
        )
        session.commit()
        yield session
    engine.dispose()


def test_require_admin_guard():
    learner = CurrentUser(id=2, email="learner@example.com", role="learner")
    with pytest.raises(HTTPException) as exc_info:
        require_admin(learner)
    assert exc_info.value.status_code == 403

    admin = CurrentUser(id=1, email="admin@example.com", role="admin")
    assert require_admin(admin) == admin


def test_extract_choices_and_alts():
    # 単一正解
    main, alts = extract_choices_and_alts("1", None)
    assert main == 1
    assert alts is None

    # 複数正解 (1と3)
    main, alts = extract_choices_and_alts("1,3", None)
    assert main == 1
    assert alts == "3"

    # カラム別指定 (correct: 2, alt: 4)
    main, alts = extract_choices_and_alts("2", "4")
    assert main == 2
    assert alts == "4"

    # 日本語混在 (1または2)
    main, alts = extract_choices_and_alts("1または2", None)
    assert main == 1
    assert alts == "2"


def test_first_exam_crud_with_alt_choices(db_session):
    # 作成（別解 alt_choices: "3"）
    create_payload = FirstExamQuestionCreate(
        grade=2,
        year=2024,
        period="前期",
        number=1,
        exam_section="問題A",
        field_id=None,
        subfield_id=None,
        text="テスト問題文です。",
        choice_1="肢1",
        choice_2="肢2",
        choice_3="肢3",
        choice_4="肢4",
        correct_choice=2,
        alt_choices="3",
        explanation="肢2が主正解、肢3も別解として正解。",
        image_file=None,
    )
    created = create_first_exam_question(create_payload, db=db_session)
    assert created.id > 0
    assert created.correct_choice == 2
    assert created.alt_choices == "3"
    qid = created.id

    # 採点テスト: 主正解 2 を選んだ場合 -> 正解
    ans_res_2 = grade_first_exam_answer(
        db_session,
        user_id=1,
        payload=AnswerRequest(question_id=qid, answers=[BlankAnswer(blank_id=qid, answer="2")]),
    )
    assert ans_res_2.is_correct is True

    # 採点テスト: 別解 3 を選んだ場合 -> 正解！
    ans_res_3 = grade_first_exam_answer(
        db_session,
        user_id=1,
        payload=AnswerRequest(question_id=qid, answers=[BlankAnswer(blank_id=qid, answer="3")]),
    )
    assert ans_res_3.is_correct is True
    assert "3．肢3" in ans_res_3.results[0].alt_answers

    # 採点テスト: 誤答 1 を選んだ場合 -> 不正解
    ans_res_1 = grade_first_exam_answer(
        db_session,
        user_id=1,
        payload=AnswerRequest(question_id=qid, answers=[BlankAnswer(blank_id=qid, answer="1")]),
    )
    assert ans_res_1.is_correct is False

    # 詳細取得
    fetched = get_first_exam_question(qid, db=db_session)
    assert fetched.alt_choices == "3"

    # 更新
    update_payload = FirstExamQuestionUpdate(
        expected_updated_at=fetched.updated_at,
        grade=2,
        year=2024,
        period="前期",
        number=1,
        exam_section="問題A",
        field_id=None,
        subfield_id=None,
        text="更新問題文",
        choice_1="肢1",
        choice_2="肢2",
        choice_3="肢3",
        choice_4="肢4",
        correct_choice=4,
        alt_choices=None,
        explanation=None,
        image_file=None,
    )
    updated = update_first_exam_question(qid, update_payload, db=db_session)
    assert updated.correct_choice == 4
    assert updated.alt_choices is None

    # 削除
    delete_first_exam_question(qid, db=db_session)


def test_first_exam_csv_parsing(db_session):
    csv_text = """grade,year,period,number,exam_section,field,subfield,text,choice_1,choice_2,choice_3,choice_4,correct_choice,explanation,image_file
2,2016,,1,選択問題,土工,,土質調査の試験方法,標準貫入試験,圧密試験,一軸圧縮,液性限界,1,,
2,2016,,2,選択問題,土工,,作業と機械,伐開,締固め,掘削,溝掘り,"1,3",解説テキスト,img01.png
"""
    res = parse_first_exam_csv_content(csv_text, db=db_session)
    assert res.total_rows == 2
    assert res.valid_rows == 2
    assert res.invalid_rows == 0
    assert len(res.items) == 2

    row1 = res.items[0]
    assert row1.number == 1
    assert row1.correct_choice == 1
    assert row1.alt_choices is None

    row2 = res.items[1]
    assert row2.number == 2
    assert row2.correct_choice == 1
    assert row2.alt_choices == "3"
    assert row2.explanation == "解説テキスト"
    assert row2.image_file == "img01.png"


def test_first_exam_allows_image_only_without_text(db_session):
    # 問題文が空でも画像があれば作成できる
    payload_with_image = FirstExamQuestionCreate(
        grade=1,
        year=2024,
        period="",
        number=1,
        text="",
        choice_1="選択肢1",
        choice_2="選択肢2",
        choice_3="選択肢3",
        choice_4="選択肢4",
        correct_choice=1,
        image_file="images/sample.png",
    )
    created = create_first_exam_question(payload_with_image, db=db_session)
    assert created.id > 0
    assert created.text == ""
    assert created.image_file == "images/sample.png"

    # 問題文も画像も空の場合はPydanticバリデーションエラー
    from pydantic import ValidationError

    with pytest.raises(ValidationError) as exc:
        FirstExamQuestionCreate(
            grade=1,
            year=2024,
            period="",
            number=2,
            text="",
            choice_1="選択肢1",
            choice_2="選択肢2",
            choice_3="選択肢3",
            choice_4="選択肢4",
            correct_choice=1,
            image_file=None,
        )
    assert "問題文を入力するか、画像を追加してください" in str(exc.value)
