"""本人のフィードバックを送信単位で一覧・確認する。"""

from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import String, case, cast, func, literal, select, update

from app.models import MockExam, MockExamAttempt, MockQuestionFeedback, PeerReview
from app.services.database import commit, utc
from app.services.peer_feedback import (
    feedback_items,
    owned_question_reviews,
    owned_reviews,
    question_unread,
    unread_condition,
)


def metadata(user_id):
    # 旧記録は同じ模試・採点者・採点日時でまとめる。新記録は一括送信IDを使う。
    legacy_key = (
        literal("peer:")
        + func.coalesce(cast(PeerReview.mock_exam_id, String), "none")
        + ":"
        + func.coalesce(cast(PeerReview.reviewer_user_id, String), "deleted")
        + ":"
        + cast(PeerReview.reviewed_at, String)
    )
    question_key = (
        literal("question:")
        + cast(MockExamAttempt.mock_exam_id, String)
        + ":"
        + func.coalesce(
            MockQuestionFeedback.content["batch_id"].as_string(),
            func.coalesce(cast(MockQuestionFeedback.reviewer_user_id, String), "deleted")
            + ":"
            + cast(MockQuestionFeedback.reviewed_at, String),
        )
    )
    return (
        owned_reviews(user_id)
        .with_only_columns(
            literal("peer").label("kind"),
            PeerReview.peer_review_id.label("id"),
            legacy_key.label("delivery_id"),
            PeerReview.mock_exam_id.label("exam_id"),
            PeerReview.reviewed_at.label("reviewed_at"),
            case((unread_condition(), 1), else_=0).label("unread"),
            PeerReview.peer_review_id.label("order_index"),
            literal(0).label("part_order"),
        )
        .union_all(
            owned_question_reviews(user_id).with_only_columns(
                literal("question").label("kind"),
                MockQuestionFeedback.feedback_id.label("id"),
                question_key.label("delivery_id"),
                MockExamAttempt.mock_exam_id.label("exam_id"),
                MockQuestionFeedback.reviewed_at.label("reviewed_at"),
                case((question_unread(), 1), else_=0).label("unread"),
                MockQuestionFeedback.unit_index.label("order_index"),
                case((MockExamAttempt.section_key == "afternoon", 1), else_=0).label("part_order"),
            )
        )
        .subquery()
    )


def list_deliveries(db, user_id, page=1, unread_only=False):
    source = metadata(user_id)
    grouped = (
        select(
            source.c.delivery_id,
            source.c.exam_id,
            func.max(source.c.reviewed_at).label("reviewed_at"),
            func.count().label("question_count"),
            func.sum(source.c.unread).label("unread_count"),
        )
        .group_by(source.c.delivery_id, source.c.exam_id)
        .subquery()
    )
    total = db.scalar(select(func.count()).select_from(grouped))
    unread = db.scalar(select(func.count()).select_from(grouped).where(grouped.c.unread_count > 0))
    query = select(grouped, MockExam.title).outerjoin(
        MockExam, MockExam.mock_exam_id == grouped.c.exam_id
    )
    if unread_only:
        query = query.where(grouped.c.unread_count > 0)
    rows = db.execute(
        query.order_by(grouped.c.reviewed_at.desc(), grouped.c.delivery_id)
        .offset((page - 1) * 20)
        .limit(20)
    ).mappings()
    return {
        "total": unread if unread_only else total,
        "unread_count": unread,
        "items": [
            {
                "delivery_id": row["delivery_id"],
                "mock_exam_title": row["title"] or "模擬問題",
                "reviewed_at": utc(row["reviewed_at"]),
                "question_count": row["question_count"],
                "unread_count": row["unread_count"],
            }
            for row in rows
        ],
    }


def delivery_rows(db, user_id, delivery_id):
    source = metadata(user_id)
    rows = (
        db.execute(
            select(source)
            .where(source.c.delivery_id == delivery_id)
            .order_by(source.c.part_order, source.c.order_index, source.c.id)
        )
        .mappings()
        .all()
    )
    if not rows:
        raise HTTPException(404, "採点結果が見つかりません。")
    return rows


def delivery_detail(db, user_id, delivery_id):
    rows = delivery_rows(db, user_id, delivery_id)
    return {"items": feedback_items(db, ((row["kind"], row["id"]) for row in rows))}


def confirm_delivery(db, user_id, delivery_id, expected):
    rows = delivery_rows(db, user_id, delivery_id)
    known = {(row["kind"], row["id"]): utc(row["reviewed_at"]) for row in rows}
    supplied = {(entry.kind, entry.id): utc(entry.expected_reviewed_at) for entry in expected}
    if len(supplied) != len(expected) or known != supplied:
        raise HTTPException(409, "採点結果が更新されました。最新の内容を確認してください。")
    try:
        for row in rows:
            model = PeerReview if row["kind"] == "peer" else MockQuestionFeedback
            key = model.peer_review_id if row["kind"] == "peer" else model.feedback_id
            result = db.execute(
                update(model)
                .where(key == row["id"], model.reviewed_at == row["reviewed_at"])
                .values(feedback_seen_at=datetime.now(UTC))
                .execution_options(synchronize_session=False)
            )
            if result.rowcount != 1:
                raise HTTPException(409, "採点結果が更新されました。最新の内容を確認してください。")
        commit(db)
    except Exception:
        db.rollback()
        raise
    return {"ok": True}
