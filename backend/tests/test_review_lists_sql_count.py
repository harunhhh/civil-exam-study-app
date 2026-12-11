"""採点待ちの一覧とフィードバックの一覧は、行が増えても SQL の本数が増えない。
小問・学習者・問題の図・採点結果の関連をまとめて読むため。架空DBのみ使用。"""

from datetime import UTC, datetime

from sqlalchemy import event
from sqlalchemy.orm import Session
from test_peer_reviews import seed_peer_review_test_data

from app.models import AnswerLog, Blank, PeerReview, Question, QuestionImage, SubQuestion, User
from app.services.peer_reviews import list_assigned_reviews


def _add_answers(engine, start, count):
    """学習者（User 2）の短文記述の解答を、小問・図つきの架空の問題で count 件足し、採点結果もつける。"""
    now = datetime.now(UTC)
    with Session(engine) as db:
        for n in range(start, start + count):
            qid = 1000 + n
            db.add(
                Question(
                    question_id=qid,
                    field_id=1,
                    grade=1,
                    year=2040,
                    number=n,
                    question_type="short_answer",
                    text=f"架空の記述問題{n}",
                )
            )
            db.flush()
            sub = SubQuestion(question_id=qid, number=1, text=f"架空の小問{n}")
            db.add(sub)
            db.flush()
            db.add_all(
                [
                    QuestionImage(question_id=qid, image_path=f"fake/{n}-0.png", label="図1"),
                    QuestionImage(
                        question_id=qid,
                        image_path=f"fake/{n}-1.png",
                        label="図2",
                        sub_question_number=1,
                    ),
                    Blank(
                        blank_id=qid,
                        question_id=qid,
                        sub_question_id=sub.sub_question_id,
                        label="A",
                        correct_answer=f"正答{n}",
                    ),
                ]
            )
            db.flush()
            db.add(
                AnswerLog(
                    answer_log_id=qid,
                    user_id=2,
                    blank_id=qid,
                    answer=f"解答{n}",
                    is_correct=None,
                    answered_at=now,
                    mock_exam_id=1,
                )
            )
            db.flush()
            db.add(
                PeerReview(
                    answer_log_id=qid,
                    mock_exam_id=1,
                    reviewer_user_id=3,
                    is_correct=n % 2 == 0,
                    comment=f"コメント{n}",
                    reviewed_at=now,
                )
            )
        db.commit()


def _selects(engine, call):
    statements = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)

    event.listen(engine, "before_cursor_execute", capture)
    try:
        result = call()
    finally:
        event.remove(engine, "before_cursor_execute", capture)
    return result, len(statements)


def test_review_list_does_not_grow_with_rows(database_api):
    _, engine = database_api
    seed_peer_review_test_data(engine)
    counts = {}
    for total, start in ((2, 0), (12, 2)):
        _add_answers(engine, start, total - start)
        with Session(engine) as db:
            admin = db.get(User, 1)
            reviews, review_sql = _selects(
                engine,
                lambda db=db, admin=admin: list_assigned_reviews(
                    db, admin, kind="short_answer", per_page=100
                ),
            )
        counts[total] = review_sql
        added = [item for item in reviews["items"] if item.question_text.startswith("架空")]
        assert len(added) == total
        # 図は共通（0）と、その空欄の小問（1）の分。小問の文も付く
        assert {len(item.question_images) for item in added} == {2}
        assert all("\n\n架空の小問" in item.question_text for item in added)
        assert all(item.learner_name for item in added)
    assert counts[2] == counts[12]
