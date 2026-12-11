"""履歴を作らず、問題・解答・図・利用者のマークを閲覧する。"""

from random import Random

from fastapi import HTTPException
from sqlalchemy import exists, func, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.db.quiz import DatabaseQuestionRepository
from app.models import AnswerLog, Blank, BlankImage, Explanation, Field, Question
from app.models.first_exam import FirstExamAnswerLog, FirstExamQuestion
from app.models.question_mark import QuestionMark
from app.services.database import commit
from app.services.first_exam_mock_sources import choices_of
from app.services.quiz import _to_public_question


def marks(db: Session, user_id: int, ids: list[int]):
    wrong = dict(
        db.execute(
            select(AnswerLog.blank_id, func.max(AnswerLog.answer_log_id))
            .where(
                AnswerLog.user_id == user_id,
                AnswerLog.blank_id.in_(ids),
                AnswerLog.is_correct.is_(False),
            )
            .group_by(AnswerLog.blank_id)
        ).all()
    )
    saved = {
        m.blank_id: m
        for m in db.scalars(
            select(QuestionMark).where(
                QuestionMark.user_id == user_id,
                QuestionMark.blank_id.in_(ids),
            )
        )
    }
    return {
        i: {
            "manual": saved[i].manual if i in saved else False,
            "wrong": wrong.get(i, 0) > (saved[i].dismissed_wrong_log_id if i in saved else 0),
        }
        for i in ids
    }


def browse(
    db: Session,
    user_id: int,
    grade: int,
    year: int | None,
    field: str | None,
    page: int,
    per_page: int,
    exam_type: str = "second",
    period: str | None = None,
    subfield_id: int | None = None,
):
    if exam_type == "first":
        statement = (
            select(FirstExamQuestion.id)
            .outerjoin(Field, FirstExamQuestion.field_id == Field.field_id)
            .where(FirstExamQuestion.grade == grade, FirstExamQuestion.deleted_at.is_(None))
        )
        if year is not None:
            statement = statement.where(FirstExamQuestion.year == year)
        if field:
            statement = statement.where(Field.name == field)
        if period:
            statement = statement.where(FirstExamQuestion.period == period)
        if subfield_id is not None:
            statement = statement.where(FirstExamQuestion.subfield_id == subfield_id)
        total = db.scalar(select(func.count()).select_from(statement.subquery()))
        ids = list(
            db.scalars(
                statement.order_by(
                    FirstExamQuestion.year.desc(),
                    FirstExamQuestion.number,
                    FirstExamQuestion.id,
                )
                .offset((page - 1) * per_page)
                .limit(per_page)
            )
        )
        if not ids:
            return {"items": [], "total": total, "page": page, "per_page": per_page}
        records = {
            r.id: r
            for r in DatabaseQuestionRepository(db).find_first_exam_candidates(grade, [], [], ids)
        }
        q_rows = {
            q.id: q
            for q in db.scalars(select(FirstExamQuestion).where(FirstExamQuestion.id.in_(ids)))
        }
        wrong_qids = set(
            db.scalars(
                select(FirstExamAnswerLog.question_id)
                .where(
                    FirstExamAnswerLog.user_id == user_id,
                    FirstExamAnswerLog.question_id.in_(ids),
                    FirstExamAnswerLog.is_correct.is_(False),
                )
                .distinct()
            )
        )
        items = []
        for qid in ids:
            r = records[qid]
            q = q_rows[qid]
            choices = choices_of(q)
            alt_answers = []
            if q.alt_choices:
                for item in q.alt_choices.split(","):
                    item = item.strip()
                    if item.isdigit() and 1 <= int(item) <= 4:
                        alt_idx = int(item)
                        if alt_idx != q.correct_choice:
                            alt_answers.append(choices[alt_idx - 1])
            items.append(
                {
                    "question": _to_public_question(r, Random(0)).model_dump(),
                    "answers": [
                        {
                            "blank_id": qid,
                            "correct_answer": choices[q.correct_choice - 1],
                            "alt_answers": alt_answers,
                            "explanation": q.explanation,
                            "images": [],
                            "manual": False,
                            "wrong": qid in wrong_qids,
                        }
                    ],
                }
            )
        return {"items": items, "total": total, "page": page, "per_page": per_page}

    statement = (
        select(Question.question_id)
        .outerjoin(Field)
        .where(
            Question.deleted_at.is_(None),
            Question.grade == grade,
            exists().where(Blank.question_id == Question.question_id, Blank.archived.is_(False)),
        )
    )
    if year is not None:
        statement = statement.where(Question.year == year)
    if field:
        statement = statement.where(Field.name == field)
    if subfield_id is not None:
        statement = statement.where(Question.subfield_id == subfield_id)
    total = db.scalar(select(func.count()).select_from(statement.subquery()))
    ids = list(
        db.scalars(
            statement.order_by(Question.year.desc(), Question.number, Question.question_id)
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
    )
    if not ids:
        return {"items": [], "total": total, "page": page, "per_page": per_page}
    records = {r.id: r for r in DatabaseQuestionRepository(db).find_candidates(grade, [], [], ids)}
    blank_ids = [b.id for r in records.values() for b in r.blanks]
    states = marks(db, user_id, blank_ids)
    explanations = {}
    for e in db.scalars(
        select(Explanation)
        .where(Explanation.blank_id.in_(blank_ids))
        .order_by(Explanation.updated_at.desc(), Explanation.explanation_id.desc())
    ):
        explanations.setdefault(e.blank_id, e.body)
    images = {}
    for img in db.scalars(
        select(BlankImage)
        .where(BlankImage.blank_id.in_(blank_ids))
        .order_by(BlankImage.blank_image_id)
    ):
        images.setdefault(img.blank_id, []).append(
            {
                "label": img.label,
                "url": f"/api/blank-images/{img.blank_image_id}",
                "purpose": img.purpose,
            }
        )
    items = []
    for qid in ids:
        r = records[qid]
        items.append(
            {
                "question": _to_public_question(r, Random(0)).model_dump(),
                "answers": [
                    {
                        "blank_id": b.id,
                        "correct_answer": b.correct_answer,
                        "alt_answers": b.alt_answers,
                        "explanation": explanations.get(b.id),
                        "images": images.get(b.id, []),
                        **states[b.id],
                    }
                    for b in r.blanks
                ],
            }
        )
    return {"items": items, "total": total, "page": page, "per_page": per_page}


def update_marks(db: Session, user_id: int, ids: list[int], manual: bool | None, clear_wrong: bool):
    if manual is None and not clear_wrong:
        raise HTTPException(400, "変更するマークを指定してください。")
    ids = list(dict.fromkeys(ids))
    valid = set(
        db.scalars(
            select(Blank.blank_id)
            .join(Question)
            .where(
                Blank.blank_id.in_(ids),
                Blank.archived.is_(False),
                Question.deleted_at.is_(None),
            )
        )
    )
    if valid != set(ids):
        raise HTTPException(404, "問題が変更または削除されています。読み込み直してください。")
    wrong = (
        dict(
            db.execute(
                select(AnswerLog.blank_id, func.max(AnswerLog.answer_log_id))
                .where(
                    AnswerLog.user_id == user_id,
                    AnswerLog.blank_id.in_(ids),
                    AnswerLog.is_correct.is_(False),
                )
                .group_by(AnswerLog.blank_id)
            ).all()
        )
        if clear_wrong
        else {}
    )
    for bid in ids:
        changes = {}
        if manual is not None:
            changes["manual"] = manual
        if clear_wrong:
            changes["dismissed_wrong_log_id"] = wrong.get(bid, 0)
        statement = insert(QuestionMark).values(user_id=user_id, blank_id=bid, **changes)
        db.execute(
            statement.on_conflict_do_update(index_elements=["user_id", "blank_id"], set_=changes)
        )
    commit(db)
    return marks(db, user_id, ids)
