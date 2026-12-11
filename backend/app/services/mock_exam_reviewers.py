"""模擬試験で、答えた人ごとの採点者を管理者が決める（F34）。"""

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import case, delete, func, select, update
from sqlalchemy.orm import Session

from app.models import AnswerLog, ExperienceAnswer, MockExam, MockExamReviewer, PeerReview, User
from app.schemas.mock_exam_reviewers import ReviewerAssignmentsInput
from app.services.database import commit, flush, utc


def exam_or_404(db: Session, mock_exam_id: int) -> MockExam:
    exam = db.get(MockExam, mock_exam_id)
    if exam is None:
        raise HTTPException(404, "模擬試験が見つかりません。")
    return exam


def person(user: User | None):
    return {"user_id": user.user_id, "name": user.name, "email": user.login_id} if user else None


def answer_counts(db: Session, mock_exam_id: int) -> dict[int, list[int]]:
    """答えた人ごとの [答えの数, 採点待ちの数]。短文記述は空欄1つ、経験記述は1件を1つと数える。"""
    counts: dict[int, list[int]] = {}
    for user_id, total, pending in db.execute(
        select(
            AnswerLog.user_id,
            func.count(),
            func.sum(case((AnswerLog.is_correct.is_(None), 1), else_=0)),
        )
        .where(AnswerLog.mock_exam_id == mock_exam_id)
        .group_by(AnswerLog.user_id)
    ):
        counts[user_id] = [int(total), int(pending or 0)]
    for user_id, total, reviewed in db.execute(
        select(ExperienceAnswer.user_id, func.count(), func.count(PeerReview.peer_review_id))
        .outerjoin(
            PeerReview, PeerReview.experience_answer_id == ExperienceAnswer.experience_answer_id
        )
        .where(ExperienceAnswer.mock_exam_id == mock_exam_id)
        .group_by(ExperienceAnswer.user_id)
    ):
        row = counts.setdefault(user_id, [0, 0])
        row[0] += int(total)
        row[1] += int(total) - int(reviewed)
    return counts


def list_assignments(db: Session, mock_exam_id: int):
    exam = exam_or_404(db, mock_exam_id)
    counts = answer_counts(db, mock_exam_id)
    assigned = {
        row.examinee_user_id: row
        for row in db.scalars(
            select(MockExamReviewer).where(MockExamReviewer.mock_exam_id == mock_exam_id)
        )
    }
    users = {
        user.user_id: user
        for user in db.scalars(select(User).where(User.deleted_at.is_(None)).order_by(User.user_id))
    }
    default_reviewer = users.get(exam.reviewer_user_id) if exam.reviewer_user_id else None
    examinees = []
    studying = {
        user.user_id for user in users.values() if user.role == "learner" and user.is_studying
    }
    for user_id in sorted(set(counts) | set(assigned) | studying):
        user = users.get(user_id)
        if user is None:
            continue
        row = assigned.get(user_id)
        total, pending = counts.get(user_id, [0, 0])
        examinees.append(
            {
                **person(user),
                "answer_count": total,
                "pending_count": pending,
                # 決めていなければ空。模擬試験の採点者（default_reviewer）が採点する
                "reviewer": person(users.get(row.reviewer_user_id)) if row else None,
                "assigned_at": utc(row.assigned_at) if row else None,
            }
        )
    return {
        "mock_exam_id": exam.mock_exam_id,
        "title": exam.title,
        "updated_at": utc(exam.updated_at),
        "is_published": exam.is_published,
        "grading_mode": exam.grading_mode,
        "default_reviewer": person(default_reviewer),
        "examinees": examinees,
        # 採点者にできる人（利用中のユーザ全員。自分の答えは採点できない）
        "candidates": [
            {**person(user), "role": user.role, "is_studying": user.is_studying}
            for user in users.values()
        ],
    }


def save_assignments(
    db: Session,
    mock_exam_id: int,
    payload: ReviewerAssignmentsInput,
    admin_id: int | None = None,
    *,
    commit_result=True,
):
    exam = exam_or_404(db, mock_exam_id)
    settings = {
        "updated_at": max(datetime.now(UTC), utc(exam.updated_at) + timedelta(microseconds=1))
    }
    if payload.grading_mode is not None:
        settings["grading_mode"] = payload.grading_mode
    if payload.admin_fallback and admin_id is not None:
        settings["reviewer_user_id"] = admin_id
    if payload.is_published is not None:
        from app.services.mock_exams import MockExamStore, validate_configuration

        data = MockExamStore(db).public(exam)
        validate_configuration(
            title=exam.title,
            grade=exam.grade,
            exam_stage=exam.exam_stage,
            grading_mode=payload.grading_mode or exam.grading_mode,
            time_limit_minutes=exam.time_limit_minutes,
            sections=data["sections"],
            is_published=payload.is_published,
            reviewer_user_id=admin_id or exam.reviewer_user_id,
        )
        settings["is_published"] = payload.is_published
    if payload.expected_updated_at is not None:
        changed = db.execute(
            update(MockExam)
            .where(
                MockExam.mock_exam_id == mock_exam_id,
                MockExam.updated_at == payload.expected_updated_at,
            )
            .values(**settings)
            .execution_options(synchronize_session=False)
        )
        if changed.rowcount != 1:
            db.rollback()
            raise HTTPException(409, "ほかの人が設定を更新しました。再読み込みしてください。")
    else:
        for key, value in settings.items():
            setattr(exam, key, value)
    ids = {item.examinee_user_id for item in payload.assignments} | {
        item.reviewer_user_id for item in payload.assignments if item.reviewer_user_id
    }
    active = set(
        db.scalars(select(User.user_id).where(User.user_id.in_(ids), User.deleted_at.is_(None)))
    )
    if ids - active:
        raise HTTPException(400, "利用中ではないユーザが含まれています。一覧を読み直してください。")
    now = datetime.now(UTC)
    for item in payload.assignments:
        db.execute(
            delete(MockExamReviewer).where(
                MockExamReviewer.mock_exam_id == mock_exam_id,
                MockExamReviewer.examinee_user_id == item.examinee_user_id,
            )
        )
        if item.reviewer_user_id is not None:
            db.add(
                MockExamReviewer(
                    mock_exam_id=mock_exam_id,
                    examinee_user_id=item.examinee_user_id,
                    reviewer_user_id=item.reviewer_user_id,
                    assigned_at=now,
                )
            )
    if commit_result:
        commit(db)
    else:
        flush(db)
    db.expire_all()
    return list_assignments(db, mock_exam_id)
