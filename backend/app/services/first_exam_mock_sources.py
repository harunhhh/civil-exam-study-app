"""一次専用テーブルを既存の模試UI・受験表示へ変換する。"""

import hashlib
import json

from sqlalchemy import func, or_, select

from app.models import FirstExamExplanationImage, FirstExamQuestion
from app.services.first_exam_images import choice_image_paths, explanation_image_paths, image_paths


def choices_of(row):
    return [f"{number}．{getattr(row, f'choice_{number}')}" for number in range(1, 5)]


def image_path(row):
    paths = image_paths(row)
    return paths[0] if paths else None


def fingerprint(row):
    fields = (
        "id",
        "grade",
        "year",
        "period",
        "number",
        "text",
        "choice_1",
        "choice_2",
        "choice_3",
        "choice_4",
        "correct_choice",
        "explanation",
        "image_file",
        "updated_at",
    )
    values = [str(getattr(row, key)) for key in fields]
    paths = image_paths(row)
    if len(paths) > 1:
        values.append(paths)
    if choice_image_paths(row):
        values.append(choice_image_paths(row))
    if explanation_image_paths(row):
        values.append(explanation_image_paths(row))
    return hashlib.sha256(json.dumps(values, ensure_ascii=False).encode()).hexdigest()


def source_record(row):
    paths = image_paths(row)
    return {
        "question_id": row.id,
        "first_exam_question_id": row.id,
        "exam_type": "first",
        "grade": row.grade,
        "year": row.year,
        "number": row.number,
        "period": row.period,
        "field_id": row.field_id,
        "subfield_id": row.subfield_id,
        "text": row.text,
        "question_type": "choice",
        "sub_questions": [],
        "deleted_at": None,
        "images": [
            {
                "image_path": path,
                "label": None,
                "sub_question_number": None,
            }
            for index, path in enumerate(paths)
        ],
        "blanks": [
            {
                "blank_id": row.id,
                "label": "1",
                "correct_answer": choices_of(row)[row.correct_choice - 1],
                "alt_answers": [],
                "choices": choices_of(row),
                "choice_images": public_choice_images(row),
                "explanation": row.explanation,
                "sub_question_number": None,
                "images": [
                    {
                        "image_path": path,
                        "label": "解説の図",
                        "purpose": "explanation",
                        "sub_question_number": None,
                    }
                    for path in explanation_image_paths(row)
                ],
            }
        ],
    }


def source_listing(
    db,
    page,
    grade=None,
    year=None,
    field_id=None,
    has_explanation=None,
    keyword=None,
    ids=None,
    period=None,
    subfield_id=None,
    no_field=False,
    no_subfield=False,
):
    statement = select(FirstExamQuestion).where(FirstExamQuestion.deleted_at.is_(None))
    if no_field:
        statement = statement.where(FirstExamQuestion.field_id.is_(None))
    if no_subfield:
        statement = statement.where(FirstExamQuestion.subfield_id.is_(None))
    for column, value in (
        (FirstExamQuestion.grade, grade),
        (FirstExamQuestion.year, year),
        (FirstExamQuestion.field_id, field_id),
        (FirstExamQuestion.subfield_id, subfield_id),
        (FirstExamQuestion.period, period),
    ):
        if value is not None:
            statement = statement.where(column == value)
    if has_explanation is not None:
        written = func.length(func.trim(func.coalesce(FirstExamQuestion.explanation, ""))) > 0
        written = or_(
            written,
            select(FirstExamExplanationImage.id)
            .where(FirstExamExplanationImage.question_id == FirstExamQuestion.id)
            .exists(),
        )
        statement = statement.where(written if has_explanation else ~written)
    if keyword:
        statement = statement.where(
            or_(
                *(
                    getattr(FirstExamQuestion, column).contains(keyword, autoescape=True)
                    for column in ("text", "choice_1", "choice_2", "choice_3", "choice_4")
                )
            )
        )
    if ids:
        statement = statement.where(FirstExamQuestion.id.in_(ids))
    rows = db.scalars(
        statement.order_by(
            FirstExamQuestion.grade,
            FirstExamQuestion.year.desc(),
            FirstExamQuestion.period,
            FirstExamQuestion.number,
            FirstExamQuestion.id,
        )
        .offset((page - 1) * 100)
        .limit(101)
    ).all()
    return {"items": [source_record(row) for row in rows[:100]], "has_more": len(rows) > 100}


def attempt_question(row):
    return {
        "question_id": row.id,
        "grade": row.grade,
        "year": row.year,
        "number": row.number,
        "field": "",
        "text": row.text,
        "question_type": "choice",
        "sub_questions": [],
        "images": public_images(row),
        "blanks": [
            {
                "blank_id": row.id,
                "label": "1",
                "choices": choices_of(row),
                "choice_images": public_choice_images(row),
                "sub_question_number": None,
            }
        ],
    }


def public_images(row):
    return [
        {
            "label": None,
            "url": f"/api/mock-exams/first-questions/{row.id}/image"
            + (f"?index={index}" if index else ""),
        }
        for index, _ in enumerate(image_paths(row))
    ]


def public_choice_images(row):
    return {
        choices_of(row)[number - 1]: [
            {
                "label": f"選択肢{number}の図{index + 1}",
                "url": f"/api/mock-exams/first-questions/{row.id}/image?choice={number}&index={index}",
            }
            for index, _ in enumerate(paths)
        ]
        for number, paths in choice_image_paths(row).items()
        if paths
    }


def public_explanation_images(row):
    return [
        {
            "label": f"解説の図{index + 1}",
            "url": f"/api/mock-exams/first-questions/{row.id}/image?explanation=true&index={index}",
            "purpose": "explanation",
        }
        for index, _ in enumerate(explanation_image_paths(row))
    ]
