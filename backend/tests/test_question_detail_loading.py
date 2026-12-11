"""空欄数が増えても詳細取得の問い合わせを増やさず、最新解説と順序を維持する。"""

from datetime import UTC, datetime

import pytest
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.models import AltAnswer, Blank, Choice, Explanation, Field, Question, Subfield, SubQuestion
from app.services.questions import public_question, public_questions


@pytest.mark.parametrize("blank_count", [1, 30])
def test_question_details_are_batched_and_latest_revision_wins(database_api, blank_count):
    _, engine = database_api
    with Session(engine) as db:
        question = Question(grade=2, year=2030, number=1, text="架空の管理用問題")
        db.add(question)
        db.flush()
        blanks = [
            Blank(question_id=question.question_id, label=str(i), correct_answer=f"正答{i}")
            for i in range(blank_count)
        ]
        db.add_all(blanks)
        db.flush()
        first_id = blanks[0].blank_id
        qid = question.question_id
        db.add_all(
            [
                AltAnswer(blank_id=first_id, text="別解A"),
                AltAnswer(blank_id=first_id, text="別解B"),
                Choice(blank_id=first_id, text="正答0"),
                Choice(blank_id=first_id, text="誤答"),
                Explanation(
                    blank_id=first_id,
                    body="同日先行版",
                    updated_by=1,
                    updated_at=datetime(2030, 1, 2, tzinfo=UTC),
                ),
                Explanation(
                    blank_id=first_id,
                    body="最新解説",
                    updated_by=1,
                    updated_at=datetime(2030, 1, 2, tzinfo=UTC),
                ),
                Explanation(
                    blank_id=first_id,
                    body="後で登録された古い日時",
                    updated_by=1,
                    updated_at=datetime(2030, 1, 1, tzinfo=UTC),
                ),
            ]
        )
        db.commit()
    statements = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)

    with Session(engine) as db:
        question = db.get(Question, qid)
        event.listen(engine, "before_cursor_execute", capture)
        try:
            result = public_question(db, question)
        finally:
            event.remove(engine, "before_cursor_execute", capture)
    # 空欄・小問・別解・選択肢・採点のポイント・解答の図・解説・問題の図の8回。空欄の数によらない
    assert len(statements) == 8
    assert len(result["blanks"]) == blank_count
    first = result["blanks"][0]
    assert first["alt_answers"] == ["別解A", "別解B"]
    assert first["choices"] == ["正答0", "誤答"]
    assert first["explanation"] == "最新解説"
    for index, blank in enumerate(result["blanks"]):
        assert (blank["label"], blank["correct_answer"]) == (str(index), f"正答{index}")
        if index:
            assert blank["alt_answers"] == []
            assert blank["choices"] is None
            assert blank["explanation"] is None


def _seed_listed_questions(engine, count):
    """大分類・小分類・小問・空欄つきの架空の問題を count 問作り、ID を返す。"""
    with Session(engine) as db:
        field = Field(name="架空の大分類", display_order=1)
        db.add(field)
        db.flush()
        subfield = Subfield(
            field_id=field.field_id, theme="架空のテーマ", name="架空の小分類", display_order=1
        )
        db.add(subfield)
        db.flush()
        ids = []
        for number in range(1, count + 1):
            classified = number % 2 == 0
            question = Question(
                grade=2,
                year=2031,
                number=number,
                text=f"架空の一覧用問題{number}",
                field_id=field.field_id if classified else None,
                subfield_id=subfield.subfield_id if classified else None,
            )
            db.add(question)
            db.flush()
            sub_question = SubQuestion(
                question_id=question.question_id, number=1, text=f"架空の小問{number}"
            )
            db.add(sub_question)
            db.flush()
            blanks = [
                Blank(
                    question_id=question.question_id,
                    sub_question_id=sub_question.sub_question_id,
                    label=label,
                    correct_answer=f"正答{number}{label}",
                )
                for label in ("イ", "ロ")
            ]
            db.add_all(blanks)
            db.flush()
            db.add_all(
                [
                    AltAnswer(blank_id=blanks[0].blank_id, text=f"別解{number}"),
                    Choice(blank_id=blanks[1].blank_id, text=f"選択肢{number}"),
                    Explanation(
                        blank_id=blanks[0].blank_id,
                        body=f"解説{number}",
                        updated_by=1,
                        updated_at=datetime(2031, 1, 1, tzinfo=UTC),
                    ),
                ]
            )
            ids.append(question.question_id)
        db.commit()
    return ids


@pytest.mark.parametrize("editor", [False, True])
def test_question_list_matches_details_and_does_not_grow_with_questions(database_api, editor):
    _, engine = database_api
    ids = _seed_listed_questions(engine, 20)
    statements = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)

    counts = {}
    # 2 問目から大分類・小分類がある。分類の有無で SQL が 2 本変わるので 2 問と 20 問で比べる
    for size in (2, 20):
        with Session(engine) as db:
            questions = [db.get(Question, qid) for qid in ids[:size]]
            statements.clear()
            event.listen(engine, "before_cursor_execute", capture)
            try:
                listed = public_questions(db, questions, editor=editor)
            finally:
                event.remove(engine, "before_cursor_execute", capture)
            counts[size] = len(statements)
            # 一覧は 1 問ずつ読んだときと同じ中身・同じ順番
            assert listed == [public_question(db, q, editor=editor) for q in questions]
    # 問題の数が増えても、SQL の本数は増えない（以前は 1 問あたり約 10 本）
    assert counts[2] == counts[20]
    assert listed[1]["field"] == "架空の大分類"
    assert listed[1]["subfield"] == "架空の小分類"
    assert [b["label"] for b in listed[0]["blanks"]] == ["イ", "ロ"]
    assert listed[0]["blanks"][0]["sub_question_number"] == 1
    assert listed[0]["sub_questions"][0]["text"] == "架空の小問1"


def test_public_questions_with_no_questions_runs_no_sql(database_api):
    _, engine = database_api
    with Session(engine) as db:
        assert public_questions(db, []) == []
