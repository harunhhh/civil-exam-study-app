"""相互採点サービス（F34）。

模擬試験の短文記述・経験記述を、答えた人ごとに管理者が決めた採点者1人が判定し、答えた本人に返す。
どの模擬試験の答えかは answer_logs.mock_exam_id・experience_answers.mock_exam_id で決まる。
答えた人の名前は採点者に出さず、採点者は自分の答えは採点しない（Q11）。
"""

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select, true, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    Announcement,
    AnnouncementAnswerAssignment,
    AnswerLog,
    Blank,
    ExperienceAnswer,
    ExperienceFormat,
    Explanation,
    Field,
    KeyPoint,
    MockExam,
    MockExamReviewer,
    MockQuestionFeedback,
    PeerReview,
    Question,
    QuestionImage,
    SubQuestion,
    User,
)
from app.schemas.peer_reviews import PeerReviewInput, PeerReviewItem
from app.services.answers import SELF_ASSESSED_TYPES
from app.services.database import commit, utc
from app.services.experience import answers_of, document_of, sections_of
from app.services.experience_questions import content_of, explicitly_waiting, public_metadata
from app.services.personal_review_requests import request_titles, requested_short_answer

MAX_COMMENT_LENGTH = 500


def reviewer_condition(user: User):
    """この人が採点者になっている答えだけに絞る条件。管理者は全部を見られる。

    答えた人ごとの採点者（mock_exam_reviewers）を決めていればその人、決めていなければ
    模擬試験の採点者（mock_exams.reviewer_user_id）が採点する。
    """
    if user.role == "admin":
        return true()
    return (
        func.coalesce(MockExamReviewer.reviewer_user_id, MockExam.reviewer_user_id) == user.user_id
    )


def with_reviewer(statement, examinee_column, mock_exam_column, *, allow_non_mock: bool = False):
    joined = (
        statement.outerjoin(MockExam, MockExam.mock_exam_id == mock_exam_column)
        if allow_non_mock
        else statement.join(MockExam, MockExam.mock_exam_id == mock_exam_column)
    )
    return joined.outerjoin(
        MockExamReviewer,
        and_(
            MockExamReviewer.mock_exam_id == mock_exam_column,
            MockExamReviewer.examinee_user_id == examinee_column,
        ),
    )


def reviewer_of(db: Session, mock_exam: MockExam, examinee_user_id: int) -> int | None:
    assigned = db.get(
        MockExamReviewer,
        {"mock_exam_id": mock_exam.mock_exam_id, "examinee_user_id": examinee_user_id},
    )
    return assigned.reviewer_user_id if assigned else mock_exam.reviewer_user_id


def list_assigned_reviews(
    db: Session,
    user: User,
    *,
    status: str = "all",
    kind: str = "all",
    page: int = 1,
    per_page: int = 20,
    learner_user_id: int | None = None,
) -> dict:
    from app.services.mock_exam_attempts import finish_expired_attempts

    finish_expired_attempts(db)
    all_items: list[PeerReviewItem] = []
    is_admin = user.role == "admin"

    # 1. 短文記述の解答（模擬試験の中で答えたもの、および管理者向けの未採点・採点済み記述）
    if kind in ("all", "short_answer"):
        rows = db.execute(
            with_reviewer(
                select(AnswerLog, Blank, Question, MockExam, PeerReview)
                .select_from(AnswerLog)
                .join(Blank, Blank.blank_id == AnswerLog.blank_id)
                .join(Question, Question.question_id == Blank.question_id)
                .join(User, User.user_id == AnswerLog.user_id),
                AnswerLog.user_id,
                AnswerLog.mock_exam_id,
                allow_non_mock=True,
            )
            .outerjoin(PeerReview, PeerReview.answer_log_id == AnswerLog.answer_log_id)
            .where(
                or_(
                    AnswerLog.mock_exam_id.is_not(None),
                    requested_short_answer(),
                    select(AnnouncementAnswerAssignment.answer_log_id)
                    .where(AnnouncementAnswerAssignment.answer_log_id == AnswerLog.answer_log_id)
                    .exists(),
                    PeerReview.peer_review_id.is_not(None),
                )
                if is_admin
                else or_(
                    AnswerLog.mock_exam_id.is_not(None),
                    select(AnnouncementAnswerAssignment.answer_log_id)
                    .where(
                        AnnouncementAnswerAssignment.answer_log_id == AnswerLog.answer_log_id,
                        AnnouncementAnswerAssignment.reviewer_user_id == user.user_id,
                    )
                    .exists(),
                ),
                true() if is_admin else AnswerLog.user_id != user.user_id,  # 管理者は全員を閲覧
                Question.question_type.in_(SELF_ASSESSED_TYPES),
                Question.deleted_at.is_(None),
                User.deleted_at.is_(None),
                or_(
                    and_(AnswerLog.mock_exam_id.is_not(None), reviewer_condition(user)),
                    select(AnnouncementAnswerAssignment.answer_log_id)
                    .where(
                        AnnouncementAnswerAssignment.answer_log_id == AnswerLog.answer_log_id,
                        True
                        if is_admin
                        else AnnouncementAnswerAssignment.reviewer_user_id == user.user_id,
                    )
                    .exists(),
                    true() if is_admin else False,
                ),
            )
        ).all()
        blank_ids = {blank.blank_id for _, blank, _, _, _ in rows}
        personal_titles = request_titles(db, [log.answer_log_id for log, _, _, _, _ in rows])
        personal_titles.update(
            dict(
                db.execute(
                    select(AnnouncementAnswerAssignment.answer_log_id, Announcement.title)
                    .join(Announcement)
                    .where(
                        AnnouncementAnswerAssignment.answer_log_id.in_(
                            [log.answer_log_id for log, _, _, _, _ in rows]
                        )
                    )
                ).all()
            )
        )
        key_points: dict[int, list[str]] = {}
        for record in db.scalars(
            select(KeyPoint)
            .where(KeyPoint.blank_id.in_(blank_ids))
            .order_by(KeyPoint.blank_id, KeyPoint.display_order)
        ):
            key_points.setdefault(record.blank_id, []).append(record.text)
        explanations: dict[int, str] = {}
        for record in db.scalars(
            select(Explanation)
            .where(Explanation.blank_id.in_(blank_ids))
            .order_by(Explanation.updated_at.desc(), Explanation.explanation_id.desc())
        ):
            explanations.setdefault(record.blank_id, record.body)
        field_names = dict(db.execute(select(Field.field_id, Field.name)).all())
        # 1 行ごとに小問・学習者・問題の図を SELECT していたので、先にまとめて読む。
        # 小問と学習者は db.get で引くので、読んだものを持っておけば SQL は出ない
        sub_ids = {blank.sub_question_id for _, blank, _, _, _ in rows if blank.sub_question_id}
        _preloaded = (
            list(db.scalars(select(SubQuestion).where(SubQuestion.sub_question_id.in_(sub_ids))))
            if sub_ids
            else []
        )
        if is_admin and rows:
            _preloaded += list(
                db.scalars(select(User).where(User.user_id.in_({log.user_id for log, *_ in rows})))
            )
        images_by_question: dict[int, list[QuestionImage]] = {}
        if rows:
            for image in db.scalars(
                select(QuestionImage)
                .where(QuestionImage.question_id.in_({q.question_id for _, _, q, _, _ in rows}))
                .order_by(QuestionImage.question_image_id)
            ):
                images_by_question.setdefault(image.question_id, []).append(image)

        for log, blank, q, mock_exam, review in rows:
            latest_explanation = explanations.get(blank.blank_id)
            label_text = f" 空欄{blank.label}" if blank.label else ""
            sub = db.get(SubQuestion, blank.sub_question_id) if blank.sub_question_id else None
            image_scopes = {0, sub.number} if sub else {0}
            images = [
                {
                    "label": image.label,
                    "url": f"/api/questions/{q.question_id}/images/{image.question_image_id}",
                }
                for image in images_by_question.get(q.question_id, [])
                if image.sub_question_number in image_scopes
            ]
            learner = db.get(User, log.user_id) if is_admin else None
            all_items.append(
                PeerReviewItem(
                    peer_review_id=review.peer_review_id if review else None,
                    question_images=images,
                    kind="short_answer",
                    learner_user_id=log.user_id if is_admin else None,
                    learner_name=learner.name if learner else None,
                    can_review=log.user_id != user.user_id,
                    answer_log_id=log.answer_log_id,
                    experience_answer_id=None,
                    mock_exam_id=mock_exam.mock_exam_id if mock_exam else None,
                    mock_exam_title=mock_exam.title
                    if mock_exam
                    else personal_titles.get(log.answer_log_id, "記述演習・採点依頼"),
                    grade=mock_exam.grade if mock_exam else str(q.grade),
                    question_title=f"{q.grade}級 {q.year}年 問題{q.number}{label_text}",
                    question_text=q.text
                    + (
                        "\n\n" + db.get(SubQuestion, blank.sub_question_id).text
                        if blank.sub_question_id and db.get(SubQuestion, blank.sub_question_id)
                        else ""
                    ),
                    field_name=field_names.get(q.field_id, "未分類"),
                    learner_answer=log.answer or "（無解答）",
                    model_answer=blank.correct_answer or latest_explanation or "",
                    explanation=latest_explanation,
                    key_points=key_points.get(blank.blank_id, []),
                    is_correct=review.is_correct if review else None,
                    comment=review.comment if review else None,
                    reviewed_at=utc(review.reviewed_at) if review else None,
                    answered_at=utc(log.answered_at),
                )
            )

    # 2. 経験記述の解答を収集（管理者は模擬試験以外の経験記述も対象）
    if kind in ("all", "experience"):
        exp_rows = db.execute(
            with_reviewer(
                select(ExperienceAnswer, ExperienceFormat, MockExam, PeerReview)
                .select_from(ExperienceAnswer)
                .join(
                    ExperienceFormat,
                    ExperienceFormat.experience_format_id == ExperienceAnswer.experience_format_id,
                )
                .join(User, User.user_id == ExperienceAnswer.user_id),
                ExperienceAnswer.user_id,
                ExperienceAnswer.mock_exam_id,
                allow_non_mock=is_admin,
            )
            .outerjoin(
                PeerReview, PeerReview.experience_answer_id == ExperienceAnswer.experience_answer_id
            )
            .where(
                true() if is_admin else ExperienceAnswer.mock_exam_id.is_not(None),
                true() if is_admin else ExperienceAnswer.user_id != user.user_id,
                User.deleted_at.is_(None),
                reviewer_condition(user),
            )
            .order_by(ExperienceAnswer.updated_at.desc())
        ).all()

        for exp_ans, exp_form, mock_exam, review in exp_rows:
            if review is None and (
                explicitly_waiting(exp_ans)
                or (
                    exp_ans.mock_exam_id is None
                    and not public_metadata(exp_ans).get("review_requested_at")
                )
            ):
                continue
            # セクションと解答を構造化
            sec_list = sections_of(exp_form)
            ans_list = answers_of(exp_ans)
            sections_data = [
                {
                    "label": sec_list[idx].get("label", f"設問{idx + 1}")
                    if idx < len(sec_list)
                    else f"設問{idx + 1}",
                    "hint": sec_list[idx].get("hint", "") if idx < len(sec_list) else "",
                    "answer": ans_list[idx] if idx < len(ans_list) else "（未記入）",
                }
                for idx in range(max(len(sec_list), len(ans_list)))
            ]
            learner = db.get(User, exp_ans.user_id) if is_admin else None
            all_items.append(
                PeerReviewItem(
                    peer_review_id=review.peer_review_id if review else None,
                    kind="experience",
                    learner_user_id=exp_ans.user_id if is_admin else None,
                    learner_name=learner.name if learner else None,
                    can_review=exp_ans.user_id != user.user_id,
                    answer_log_id=None,
                    experience_answer_id=exp_ans.experience_answer_id,
                    mock_exam_id=mock_exam.mock_exam_id if mock_exam else None,
                    mock_exam_title=mock_exam.title
                    if mock_exam
                    else content_of(exp_ans).get("request_title", "経験記述・採点依頼"),
                    grade=mock_exam.grade if mock_exam else str(exp_form.grade),
                    question_title=f"経験記述：{exp_form.title}",
                    question_text=(document_of(exp_form) or {}).get("introduction"),
                    question_images=public_metadata(exp_ans).get("problem_images", []),
                    field_name="経験記述",
                    learner_answer=sections_data,
                    model_answer="設問の指示に従って具体的かつ論理的に記述されているか確認してください。",
                    explanation=None,
                    key_points=[
                        "工事概要（工事名・工期・発注者等）が具体的に書かれているか",
                        "技術的課題と検討項目が明確に書かれているか",
                        "現場で実施した具体的な処置・対策が書かれているか",
                    ],
                    is_correct=review.is_correct if review else None,
                    comment=review.comment if review else None,
                    reviewed_at=utc(review.reviewed_at) if review else None,
                    answered_at=utc(exp_ans.updated_at),
                )
            )

    # 判定日時・解答日時の降順でソート
    all_items.sort(key=lambda item: item.answered_at, reverse=True)

    pending_count = sum(1 for item in all_items if item.is_correct is None and item.can_review)

    # status フィルタ
    if status == "pending":
        filtered_items = [item for item in all_items if item.is_correct is None]
    elif status == "reviewed":
        filtered_items = [item for item in all_items if item.is_correct is not None]
    else:
        filtered_items = all_items

    # 回答者ごとの件数は、ページに分ける前の（表示の条件に合う）すべてで数える
    learner_totals: dict[int, dict] = {}
    for item in filtered_items:
        if item.learner_user_id is None:
            continue
        row = learner_totals.setdefault(
            item.learner_user_id,
            {
                "learner_user_id": item.learner_user_id,
                "learner_name": item.learner_name or "対象者",
                "total": 0,
                "pending_count": 0,
            },
        )
        row["total"] += 1
        if item.is_correct is None and item.can_review:
            row["pending_count"] += 1
    if learner_user_id is not None:
        filtered_items = [
            item for item in filtered_items if item.learner_user_id == learner_user_id
        ]

    total = len(filtered_items)
    start = (page - 1) * per_page
    end = start + per_page
    paginated = filtered_items[start:end]

    return {
        "items": paginated,
        "total": total,
        "pending_count": pending_count,
        "page": page,
        "per_page": per_page,
        "learner_totals": sorted(
            learner_totals.values(), key=lambda row: (row["learner_name"], row["learner_user_id"])
        ),
    }


def next_review_time(db, payloads, now):
    answer_ids = [item.answer_log_id for item in payloads if item.answer_log_id is not None]
    experience_ids = [
        item.experience_answer_id for item in payloads if item.experience_answer_id is not None
    ]
    timestamps = db.execute(
        select(PeerReview.reviewed_at, MockQuestionFeedback.reviewed_at)
        .outerjoin(
            MockQuestionFeedback,
            PeerReview.question_feedback_id == MockQuestionFeedback.feedback_id,
        )
        .where(
            or_(
                PeerReview.answer_log_id.in_(answer_ids),
                PeerReview.experience_answer_id.in_(experience_ids),
            )
        )
    )
    # One version for the whole delivery, newer than every affected review.
    return max(
        [now]
        + [
            utc(value) + timedelta(microseconds=1)
            for pair in timestamps
            for value in pair
            if value is not None
        ]
    )


def save_peer_review(
    db: Session,
    user: User,
    payload: PeerReviewInput,
    *,
    commit_result=True,
    sync_question=True,
    allow_admin_self=False,
    reviewed_at=None,
) -> dict:
    if payload.answer_log_id is None and payload.experience_answer_id is None:
        raise HTTPException(422, "短文記述または経験記述の解答IDを指定してください。")
    if payload.answer_log_id is not None and payload.experience_answer_id is not None:
        raise HTTPException(422, "短文記述と経験記述は同時に指定できません。")

    mock_exam = db.get(MockExam, payload.mock_exam_id) if payload.mock_exam_id is not None else None
    if payload.mock_exam_id is not None and not mock_exam:
        raise HTTPException(404, "模擬試験が見つかりません。")

    def require_reviewer(examinee_user_id: int, answer_mock_exam_id: int | None) -> None:
        # 模擬試験の中で書いた答えは採点者（または管理者）、通常演習・経験記述は管理者が判定する
        if mock_exam is not None:
            if answer_mock_exam_id != mock_exam.mock_exam_id:
                raise HTTPException(400, "この模擬試験の答えではありません。")
            if (
                user.role != "admin"
                and reviewer_of(db, mock_exam, examinee_user_id) != user.user_id
            ):
                raise HTTPException(403, "この答えの採点者ではありません。")
        else:
            if answer_mock_exam_id is not None:
                raise HTTPException(400, "模擬試験の答えには模擬試験IDを指定してください。")
            assigned = (
                db.get(AnnouncementAnswerAssignment, payload.answer_log_id)
                if payload.answer_log_id
                else None
            )
            if user.role != "admin" and (
                assigned is None or assigned.reviewer_user_id != user.user_id
            ):
                raise HTTPException(403, "この答えの採点者ではありません。")
        if examinee_user_id == user.user_id and not (allow_admin_self and user.role == "admin"):
            raise HTTPException(400, "自分の解答は採点できません。")

    now = reviewed_at or next_review_time(db, [payload], datetime.now(UTC))

    def store_result(review, **ids):
        if (
            review is not None
            and review.is_correct == payload.is_correct
            and review.comment == payload.comment
        ):
            return review
        expected = utc(payload.expected_reviewed_at) if payload.expected_reviewed_at else None
        current = utc(review.reviewed_at) if review else None
        if payload.check_version and expected != current:
            raise HTTPException(
                409,
                "別の画面で採点結果が更新されました。入力を控え、最新の結果を確認してください。",
            )
        if review is None:
            review = PeerReview(
                **ids,
                mock_exam_id=mock_exam.mock_exam_id if mock_exam else None,
                reviewer_user_id=user.user_id,
                is_correct=payload.is_correct,
                comment=payload.comment,
                reviewed_at=now,
            )
            db.add(review)
            try:
                db.flush()
            except IntegrityError:
                db.rollback()
                raise HTTPException(
                    409, "ほかの人が先に採点しました。入力は保持して最新の結果を確認してください。"
                ) from None
        else:
            changed = db.execute(
                update(PeerReview)
                .where(
                    PeerReview.peer_review_id == review.peer_review_id,
                    PeerReview.reviewed_at == review.reviewed_at,
                )
                .values(
                    is_correct=payload.is_correct,
                    comment=payload.comment,
                    reviewed_at=now,
                    reviewer_user_id=user.user_id,
                    feedback_seen_at=None,
                )
                .execution_options(synchronize_session=False)
            )
            if changed.rowcount != 1:
                db.rollback()
                raise HTTPException(
                    409, "ほかの人が先に採点結果を更新しました。入力を保持して再確認してください。"
                )
            db.refresh(review)
        if sync_question and review.question_feedback_id is not None:
            from app.services.mock_question_feedback import sync_legacy_feedback

            sync_legacy_feedback(db, review)
        return review

    # 短文記述の場合
    if payload.answer_log_id is not None:
        log = db.get(AnswerLog, payload.answer_log_id)
        if not log:
            raise HTTPException(404, "短文記述の解答が見つかりません。")
        require_reviewer(log.user_id, log.mock_exam_id)

        review = db.scalar(select(PeerReview).where(PeerReview.answer_log_id == log.answer_log_id))
        review = store_result(review, answer_log_id=log.answer_log_id, experience_answer_id=None)

        # 解答ログの正誤も判定結果で更新（F34: 成績・進捗の集計に反映）
        log.is_correct = payload.is_correct
        from app.services.announcement_reviewers import sync_answer_result

        sync_answer_result(db, log.answer_log_id, payload.is_correct)

    # 経験記述の場合
    else:
        exp_ans = db.get(ExperienceAnswer, payload.experience_answer_id)
        if not exp_ans:
            raise HTTPException(404, "経験記述の解答が見つかりません。")
        require_reviewer(exp_ans.user_id, exp_ans.mock_exam_id)
        if explicitly_waiting(exp_ans):
            raise HTTPException(409, "この解答はまだ採点を依頼されていません。")

        review = db.scalar(
            select(PeerReview).where(
                PeerReview.experience_answer_id == exp_ans.experience_answer_id
            )
        )
        review = store_result(
            review, answer_log_id=None, experience_answer_id=exp_ans.experience_answer_id
        )

    if commit_result:
        commit(db)
    else:
        db.flush()
    return {
        "peer_review_id": review.peer_review_id,
        "is_correct": review.is_correct,
        "comment": review.comment,
        "reviewed_at": utc(review.reviewed_at),
    }


def count_pending_reviews(db: Session, user: User) -> int:
    """採点待ち件数を取得（マイページ表示用）。"""
    res = list_assigned_reviews(db, user, status="pending", page=1, per_page=1)
    return res["pending_count"]
