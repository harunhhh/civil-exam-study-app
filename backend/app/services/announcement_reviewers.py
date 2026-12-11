"""配信前のペア指定と、お知らせの自由記述答案の担当者を扱う。"""

from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import and_, delete, exists, false, or_, select, update

from app.models import (
    AnnouncementAnswerAssignment,
    AnnouncementLearningRun,
    AnnouncementRecipient,
    AnnouncementReviewer,
    AnswerLog,
    Blank,
    Choice,
    MockExamItem,
    PeerReview,
    Question,
    SubQuestion,
    User,
)


def free_response_available(db, question_ids, selections=(), mock_ids=()):
    if mock_ids and db.scalar(
        select(
            exists(
                select(MockExamItem.mock_exam_id).where(
                    MockExamItem.mock_exam_id.in_(mock_ids),
                    MockExamItem.experience_format_id.is_not(None),
                )
            )
        )
    ):
        return True
    selected = {item.question_id: item.sub_question_ids for item in selections}
    direct = (
        or_(
            *[
                and_(
                    Question.question_id == qid,
                    Blank.sub_question_id.in_(selected[qid]) if qid in selected else True,
                )
                for qid in question_ids
            ]
        )
        if question_ids
        else false()
    )
    mock = (
        exists(
            select(MockExamItem.mock_exam_id).where(
                MockExamItem.mock_exam_id.in_(mock_ids),
                MockExamItem.question_id == Question.question_id,
                or_(
                    MockExamItem.sub_question_number.is_(None),
                    exists(
                        select(SubQuestion.sub_question_id).where(
                            SubQuestion.sub_question_id == Blank.sub_question_id,
                            SubQuestion.number == MockExamItem.sub_question_number,
                        )
                    ),
                ),
            )
        )
        if mock_ids
        else false()
    )
    return bool(
        db.scalar(
            select(
                exists(
                    select(Blank.blank_id)
                    .join(Question)
                    .where(
                        Question.deleted_at.is_(None),
                        Question.question_type == "short_answer",
                        Blank.archived.is_(False),
                        ~exists(select(Choice.choice_id).where(Choice.blank_id == Blank.blank_id)),
                        or_(direct, mock),
                    )
                )
            )
        )
    )


def reviewer_options(db, payload):
    users = list(db.scalars(select(User).where(User.deleted_at.is_(None)).order_by(User.user_id)))
    candidates = [
        {
            "user_id": row.user_id,
            "name": row.name,
            "email": row.login_id,
            "role": row.role,
            "is_studying": row.is_studying,
        }
        for row in users
    ]
    return {
        "available": free_response_available(
            db, payload.question_ids, payload.question_selections, payload.mock_exam_ids
        ),
        "candidates": candidates,
        "examinees": [
            row
            for row in candidates
            if row["role"] == "learner" and (payload.target_audience == "all" or row["is_studying"])
        ],
    }


def public_settings(db, notice_id):
    return [
        {"examinee_user_id": row.examinee_user_id, "reviewer_user_id": row.reviewer_user_id}
        for row in db.scalars(
            select(AnnouncementReviewer)
            .where(AnnouncementReviewer.announcement_id == notice_id)
            .order_by(AnnouncementReviewer.examinee_user_id)
        )
    ]


def apply_settings(db, notice, payload, actor_id):
    from app.models import MockExam
    from app.schemas.mock_exam_reviewers import ReviewerAssignmentsInput
    from app.services.mock_exam_reviewers import save_assignments
    from app.services.notice_mock_deliveries import create_delivery, delivery_exam

    normal = free_response_available(db, payload.question_ids, payload.question_selections)
    if not normal:
        db.execute(
            delete(AnnouncementReviewer).where(
                AnnouncementReviewer.announcement_id == notice.announcement_id
            )
        )
    if payload.reviewer_assignments is None:
        return
    options = reviewer_options(db, payload)
    if payload.reviewer_assignments and not options["available"]:
        raise HTTPException(422, "採点ペアを設定できるのは、自由記述の解答がある短文記述問題です。")
    active = {row["user_id"] for row in options["candidates"]}
    eligible = {row["user_id"] for row in options["examinees"]}
    eligible.update(
        db.scalars(
            select(AnnouncementRecipient.user_id).where(
                AnnouncementRecipient.announcement_id == notice.announcement_id,
                AnnouncementRecipient.user_id.in_(active),
            )
        )
    )
    for item in payload.reviewer_assignments:
        if item.examinee_user_id not in eligible or (
            item.reviewer_user_id is not None and item.reviewer_user_id not in active
        ):
            raise HTTPException(422, "配信対象外の回答者または利用中でない採点者が含まれています。")
    now = datetime.now(UTC)
    if normal:
        db.execute(
            delete(AnnouncementReviewer).where(
                AnnouncementReviewer.announcement_id == notice.announcement_id
            )
        )
        for item in payload.reviewer_assignments:
            db.add(
                AnnouncementReviewer(
                    announcement_id=notice.announcement_id,
                    examinee_user_id=item.examinee_user_id,
                    reviewer_user_id=item.reviewer_user_id,
                    assigned_at=now,
                )
            )
        # 採点済みは担当者を保持し、未採点の答案だけ新しい担当へ回す。
        for user_id in eligible:
            assignment = next(
                (row for row in payload.reviewer_assignments if row.examinee_user_id == user_id),
                None,
            )
            db.execute(
                update(AnnouncementAnswerAssignment)
                .where(
                    AnnouncementAnswerAssignment.announcement_id == notice.announcement_id,
                    AnnouncementAnswerAssignment.answer_log_id.in_(
                        select(AnswerLog.answer_log_id).where(AnswerLog.user_id == user_id)
                    ),
                    ~exists(
                        select(PeerReview.peer_review_id).where(
                            PeerReview.answer_log_id == AnnouncementAnswerAssignment.answer_log_id
                        )
                    ),
                )
                .values(
                    reviewer_user_id=assignment.reviewer_user_id if assignment else None,
                    assigned_at=now,
                )
            )
    for source_id in payload.mock_exam_ids:
        if not free_response_available(db, [], mock_ids=[source_id]):
            continue
        delivered = delivery_exam(db, notice.announcement_id, source_id) or create_delivery(
            db, notice, db.get(MockExam, source_id)
        )
        save_assignments(
            db,
            delivered.mock_exam_id,
            ReviewerAssignmentsInput(
                assignments=payload.reviewer_assignments, admin_fallback=True, grading_mode="peer"
            ),
            actor_id,
            commit_result=False,
        )


def current_assignment(db, notice_id, user_id):
    return db.get(AnnouncementReviewer, (notice_id, user_id)) if notice_id else None


def assign_answer(db, notice_id, run_id, setting, log):
    if log.is_correct is not None:
        return
    tracked_run_id = run_id if db.get(AnnouncementLearningRun, run_id) else None
    db.add(
        AnnouncementAnswerAssignment(
            answer_log_id=log.answer_log_id,
            announcement_id=notice_id,
            run_id=tracked_run_id,
            reviewer_user_id=setting.reviewer_user_id,
            assigned_at=datetime.now(UTC),
        )
    )


def sync_answer_result(db, answer_log_id, is_correct):
    assignment = db.get(AnnouncementAnswerAssignment, answer_log_id)
    run = (
        db.get(AnnouncementLearningRun, assignment.run_id)
        if assignment and assignment.run_id
        else None
    )
    if run is None:
        return
    changed = {}
    for index, unit in run.answers.items():
        ids = unit.get("answer_log_ids", {})
        changed[index] = {
            **unit,
            "results": [
                {**result, "is_correct": is_correct}
                if ids.get(str(result["blank_id"])) == answer_log_id
                else result
                for result in unit.get("results", [])
            ],
        }
    run.answers = changed
