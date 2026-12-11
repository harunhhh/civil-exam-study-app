"""お知らせ・模擬試験の一覧は、関連をまとめて読む。1 件ずつ組み立てたときと同じ中身で、
件数が増えても SQL の本数が増えないこと。テスト用メモリーDBのみ使用。"""

from datetime import UTC, datetime

import pytest
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.models import (
    Announcement,
    AnnouncementCheck,
    AnnouncementQuestion,
    MockExam,
    MockExamQuestion,
    Question,
)
from app.schemas.auth import CurrentUser
from app.services.announcements import AnnouncementStore
from app.services.mock_exams import MockExamStore

ADMIN = CurrentUser(id=1, email="admin@example.com", role="admin")
LEARNER = CurrentUser(id=2, email="learner@example.com", role="learner")


def _seed(engine, count, year=2032):
    """架空の問題 3 問と、リンク付き・本文だけのお知らせ、模擬試験を count 件ずつ作る。"""
    now = datetime.now(UTC)
    with Session(engine) as db:
        questions = [
            Question(grade=2, year=year, number=n, text=f"架空の問題{n}", question_type="fill_in")
            for n in (1, 2, 3)
        ]
        db.add_all(questions)
        db.flush()
        qids = [q.question_id for q in questions]
        for n in range(count):
            notice = Announcement(
                title=f"架空のお知らせ{n}",
                content="本文",
                target_audience="all",
                created_at=now,
                published_at=now,
            )
            db.add(notice)
            db.flush()
            if n % 2:
                db.add_all(
                    [
                        AnnouncementQuestion(
                            announcement_id=notice.announcement_id, question_id=qid, order_num=i
                        )
                        for i, qid in enumerate(reversed(qids[: 1 + n % 3]), start=1)
                    ]
                )
            if n % 3 == 0:
                db.add(
                    AnnouncementCheck(
                        announcement_id=notice.announcement_id,
                        user_id=LEARNER.id,
                        checked_at=now,
                        check_method="manual",
                    )
                )
            exam = MockExam(title=f"架空の模試{n:02d}", grade="2", created_at=now, updated_at=now)
            db.add(exam)
            db.flush()
            db.add_all(
                [
                    MockExamQuestion(mock_exam_id=exam.mock_exam_id, question_id=qid, order_num=i)
                    for i, qid in enumerate(reversed(qids), start=1)
                ]
            )
        db.commit()


def _count_selects(engine, run):
    statements = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)

    event.listen(engine, "before_cursor_execute", capture)
    try:
        result = run()
    finally:
        event.remove(engine, "before_cursor_execute", capture)
    return result, len(statements)


@pytest.mark.parametrize("user,admin", [(ADMIN, True), (LEARNER, False)])
def test_announcement_listing_matches_one_by_one(database_api, user, admin):
    _, engine = database_api
    _seed(engine, 6)
    with Session(engine) as db:
        store = AnnouncementStore(db)
        listed = store.listing(user, admin=admin)["items"]
        rows = [db.get(Announcement, item["announcement_id"]) for item in listed]
        assert listed == [store.public(row, user, admin=admin) for row in rows]
        assert any(item["question_ids"] for item in listed)
        if not admin:
            assert any(item["checked"] for item in listed)
            assert not all(item["checked"] for item in listed)


def test_learner_announcement_listing_does_not_grow(database_api):
    _, engine = database_api
    counts = {}
    for total in (4, 12):
        with Session(engine) as db:
            for row in db.query(Announcement):
                row.deleted_at = datetime.now(UTC)
            db.commit()
        _seed(engine, total, year=2030 + total)
        with Session(engine) as db:
            _, counts[total] = _count_selects(
                engine, lambda db=db: AnnouncementStore(db).listing(LEARNER)
            )
    assert counts[4] == counts[12]


def test_mock_exam_listing_matches_one_by_one_and_does_not_grow(database_api):
    _, engine = database_api
    _seed(engine, 2)
    with Session(engine) as db:
        small, small_count = _count_selects(engine, lambda: MockExamStore(db).listing(1))
    _seed(engine, 10, year=2033)
    with Session(engine) as db:
        store = MockExamStore(db)
        listed, large_count = _count_selects(engine, lambda: store.listing(1))
        rows = [db.get(MockExam, item["mock_exam_id"]) for item in listed["items"]]
        assert listed["items"] == [store.public(row) for row in rows]
        # 問題の並びは登録の順、問題の要約は ID の小さい順（今までと同じ）
        first = listed["items"][0]
        assert first["question_ids"] == sorted(first["question_ids"], reverse=True)
        ids = [q["question_id"] for q in first["question_summaries"]]
        assert ids == sorted(ids)
    assert len(small["items"]) == 2
    assert len(listed["items"]) == 12
    assert small_count == large_count


def test_public_mock_exam_listing_does_not_grow(database_api):
    """学習者向けの模擬試験の一覧も、模擬試験の数だけ SQL が増えない。"""
    from app.services.mock_exam_attempts import public_exams

    _, engine = database_api
    counts = {}
    for total, year in ((2, 2034), (10, 2035)):
        _seed(engine, total - (2 if total == 10 else 0), year=year)
        with Session(engine) as db:
            for exam in db.query(MockExam):
                exam.is_published = True
            db.commit()
        with Session(engine) as db:
            listed, counts[total] = _count_selects(
                engine, lambda db=db: public_exams(db, LEARNER.id)
            )
        assert len(listed["items"]) == total
        assert all(item["sections"][0]["question_count"] == 3 for item in listed["items"])
    assert counts[2] == counts[10]
