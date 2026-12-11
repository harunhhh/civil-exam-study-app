"""配信ごとの試験IDで、既存の受験・解答・採点APIの範囲を分離する。"""

from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select

from app.models import (
    MockExam,
    MockExamItem,
    MockExamQuestion,
    MockExamReviewer,
    MockExamSection,
    User,
)
from app.schemas.auth import CurrentUser
from app.services.database import flush, utc


def delivery_exam(db, notice_id, source_id):
    return db.scalar(
        select(MockExam).where(
            MockExam.announcement_id == notice_id, MockExam.source_mock_exam_id == source_id
        )
    )


def create_delivery(db, notice, source):
    existing = delivery_exam(db, notice.announcement_id, source.mock_exam_id)
    if existing:
        return existing
    if source.source_mock_exam_id is not None:
        raise HTTPException(422, "配信済みの模試を別の配信元として指定できません。")
    users = {u.user_id: u for u in db.scalars(select(User).where(User.deleted_at.is_(None)))}
    default_reviewer = users.get(notice.created_by_user_id)
    if default_reviewer is None or default_reviewer.role != "admin":
        default_reviewer = next((u for u in users.values() if u.role == "admin"), None)
    if default_reviewer is None:
        raise HTTPException(422, "未割当の回答を担当する管理者が見つかりません。")
    now = datetime.now(UTC)
    row = MockExam(
        announcement_id=notice.announcement_id,
        source_mock_exam_id=source.mock_exam_id,
        title=f"{notice.title[:45]}｜{source.title[:50]}",
        grade=source.grade,
        grading_mode=source.grading_mode,
        exam_stage=source.exam_stage,
        time_limit_minutes=source.time_limit_minutes,
        reviewer_user_id=default_reviewer.user_id,
        is_published=source.is_published,
        created_at=now,
        updated_at=source.updated_at,
    )
    db.add(row)
    flush(db)
    for model, fields in (
        (MockExamQuestion, ("question_id", "order_num")),
        (MockExamSection, ("section_key", "time_limit_minutes", "slot_count")),
    ):
        db.add_all(
            [
                model(mock_exam_id=row.mock_exam_id, **{key: getattr(item, key) for key in fields})
                for item in db.scalars(
                    select(model).where(model.mock_exam_id == source.mock_exam_id)
                )
            ]
        )
    flush(db)
    fields = (
        "section_key",
        "order_num",
        "question_id",
        "first_exam_question_id",
        "experience_format_id",
        "sub_question_number",
    )
    db.add_all(
        [
            MockExamItem(
                mock_exam_id=row.mock_exam_id, **{key: getattr(item, key) for key in fields}
            )
            for item in db.scalars(
                select(MockExamItem).where(MockExamItem.mock_exam_id == source.mock_exam_id)
            )
        ]
    )
    for pair in db.scalars(
        select(MockExamReviewer).where(MockExamReviewer.mock_exam_id == source.mock_exam_id)
    ):
        examinee = users.get(pair.examinee_user_id)
        if (
            examinee
            and examinee.role == "learner"
            and examinee.is_studying
            and pair.reviewer_user_id in users
        ):
            db.add(
                MockExamReviewer(
                    mock_exam_id=row.mock_exam_id,
                    examinee_user_id=pair.examinee_user_id,
                    reviewer_user_id=pair.reviewer_user_id,
                    assigned_at=now,
                )
            )
    flush(db)
    return row


def require_delivery_access(db, exam, user_id, *, include_expired=False):
    """配信分を元の模試の一般公開URLから迂回して開始できないようにする。"""
    if getattr(exam, "source_mock_exam_id", None) is None:
        return
    from app.services.announcements import AnnouncementStore, visible_to

    person = db.get(User, user_id)
    source = db.get(MockExam, exam.source_mock_exam_id)
    if not person or person.deleted_at is not None or not source or not source.is_published:
        raise HTTPException(404, "この配信の模擬試験を利用できません。")
    user = CurrentUser(id=person.user_id, email=person.login_id, name=person.name, role=person.role)
    store = AnnouncementStore(db)
    notice = store.get(exam.announcement_id, user, admin=True) if exam.announcement_id else None
    if (
        notice is None
        or notice.deleted_at is not None
        or exam.source_mock_exam_id not in store.mock_exam_ids(notice)
    ):
        raise HTTPException(404, "この配信の模擬試験を利用できません。")
    now = datetime.now(UTC)
    # 終了済みの一覧では期限だけを緩める。公開前・対象外・削除済みは緩めない。
    if user.role != "admin" and (
        not visible_to(notice, user, now, is_studying=person.is_studying)
        and not (
            include_expired
            and notice.expires_at is not None
            and (notice.starts_at is None or utc(notice.starts_at) <= now)
            and (notice.target_audience == "all" or person.is_studying)
        )
    ):
        raise HTTPException(404, "この配信の模擬試験を利用できません。")
