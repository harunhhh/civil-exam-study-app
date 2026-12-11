"""本人の振り返り専用検索。ページ分割前に条件を適用し、Cの表示契約を再利用する。"""

from fastapi import HTTPException
from sqlalchemy import func, select

from app.models import AnswerLog, ExperienceAnswer, ExperienceFormat, PeerReview, Question
from app.models.first_exam import FirstExamAnswerLog, FirstExamQuestion
from app.services.experience import public_answer
from app.services.progress import answer_statement, first_exam_answer_statement, learner_answers


def history(
    db,
    user_id,
    *,
    kind,
    page,
    per_page,
    grade=None,
    year=None,
    feedback="all",
    result="all",
    answer_id=None,
):
    if kind == "experience":
        model = ExperienceAnswer
        identity = model.experience_answer_id
        grade_column = ExperienceFormat.grade
        source = select(model).join(ExperienceFormat).where(model.user_id == user_id)
        review_condition = PeerReview.experience_answer_id == identity
        review = select(PeerReview.peer_review_id).where(review_condition).exists()
        correct = select(PeerReview.is_correct).where(review_condition).scalar_subquery()
        year_column = func.json_extract(model.content, "$.source_question.year")
        timestamp = model.updated_at
    else:
        first = kind == "first"
        model = FirstExamAnswerLog if first else AnswerLog
        question = FirstExamQuestion if first else Question
        identity = model.id if first else model.answer_log_id
        source = first_exam_answer_statement(user_id) if first else answer_statement(user_id)
        if not first:
            source = source.where(Question.question_type == "short_answer")
        grade_column, year_column = question.grade, question.year
        review = (
            (select(PeerReview.peer_review_id).where(PeerReview.answer_log_id == identity).exists())
            if not first
            else None
        )
        correct = model.is_correct
        timestamp = model.answered_at

    # 候補はこの種別の全履歴から取得する。現在のページや選択条件で欠落させない。
    years = (
        list(
            db.scalars(
                source.with_only_columns(year_column)
                .where(year_column.is_not(None))
                .distinct()
                .order_by(year_column.desc())
            )
        )
        if year_column is not None
        else []
    )
    if grade is not None:
        source = source.where(grade_column == (str(grade) if kind == "experience" else grade))
    if year is not None:
        source = (
            source.where(year_column == year) if year_column is not None else source.where(False)
        )
    if feedback != "all":
        source = source.where(
            (review if feedback == "yes" else ~review) if review is not None else feedback == "no"
        )
    if result == "pending" and kind == "experience":
        source = source.where(
            (model.mock_exam_id.is_not(None))
            | (func.json_extract(model.content, "$.review_requested_at").is_not(None))
        )
    if result != "all":
        source = source.where(
            correct.is_(None) if result == "pending" else correct.is_(result == "correct")
        )
    if answer_id is not None:
        source = source.where(identity == answer_id)
    total = db.scalar(select(func.count()).select_from(source.subquery()))
    pages = max(1, (total + per_page - 1) // per_page)
    page = min(page, pages)
    rows = list(
        db.scalars(
            source.order_by(timestamp.desc(), identity.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    )
    if answer_id is not None and not rows:
        raise HTTPException(404, "この解答は見つからないか、閲覧できません。")
    if kind == "experience":
        ids = [row.experience_answer_id for row in rows]
        formats = {
            f.experience_format_id: f
            for f in db.scalars(
                select(ExperienceFormat).where(
                    ExperienceFormat.experience_format_id.in_(
                        {row.experience_format_id for row in rows}
                    )
                )
            )
        }
        reviews = {
            p.experience_answer_id: p
            for p in db.scalars(select(PeerReview).where(PeerReview.experience_answer_id.in_(ids)))
        }
        items = [
            public_answer(
                row, formats[row.experience_format_id], reviews.get(row.experience_answer_id)
            )
            for row in rows
        ]
    else:
        ids = [row.id if kind == "first" else row.answer_log_id for row in rows]
        items = (
            learner_answers(
                db,
                user_id,
                1,
                per_page,
                own=True,
                written_only=kind == "second",
                exam_type=kind,
                _answer_log_ids=ids,
            )["items"]
            if ids
            else []
        )
    return {
        "items": [{**item, "kind": kind} for item in items],
        "total": total,
        "page": page,
        "per_page": per_page,
        "years": years,
    }
