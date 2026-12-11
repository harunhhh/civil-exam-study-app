"""サーバー採点と履歴保存を1トランザクションで行う。"""

import unicodedata
from collections.abc import Callable
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AltAnswer,
    AnswerLog,
    Blank,
    BlankImage,
    Choice,
    Explanation,
    FirstExamAnswerLog,
    FirstExamQuestion,
    MockExam,
    MockExamQuestion,
    Question,
    SubQuestion,
)
from app.schemas.answers import AnswerRequest, AnswerResponse, BlankResult, ResultImage
from app.services.database import commit
from app.services.first_exam_mock_sources import public_explanation_images


def blank_image_url(blank_image_id: int) -> str:
    return f"/api/blank-images/{blank_image_id}"


# 一字一句の一致では採点できないため、答えを見た利用者が自分で正誤を選ぶ形式
SELF_ASSESSED_TYPES = {"short_answer", "correction"}


def normalize_answer(value: str) -> str:
    return "".join(unicodedata.normalize("NFKC", value).split())


def grade_first_exam_answer(
    db: Session,
    user_id: int,
    payload: AnswerRequest,
    *,
    commit_result: bool = True,
) -> AnswerResponse:
    question = db.get(FirstExamQuestion, payload.question_id)
    if question is None or question.deleted_at is not None:
        raise HTTPException(
            404, "一次試験の問題が見つかりません。出題条件の選択に戻り、問題を選び直してください。"
        )
    choices = [f"{number}．{getattr(question, f'choice_{number}')}" for number in range(1, 5)]
    correct_choice_num = question.correct_choice
    correct_text = choices[correct_choice_num - 1]

    answer_entry = payload.answers[0] if payload.answers else None
    user_answer_str = answer_entry.answer.strip() if answer_entry else ""

    selected_num = None
    if user_answer_str in {"1", "2", "3", "4"}:
        selected_num = int(user_answer_str)
    elif user_answer_str:
        for idx, ch in enumerate(choices, start=1):
            if user_answer_str == ch or user_answer_str == getattr(question, f"choice_{idx}"):
                selected_num = idx
                break

    alt_numbers = []
    if question.alt_choices:
        for item in question.alt_choices.split(","):
            item_clean = item.strip()
            if item_clean.isdigit():
                alt_num = int(item_clean)
                if 1 <= alt_num <= 4:
                    alt_numbers.append(alt_num)

    is_correct = (selected_num == correct_choice_num) or (selected_num in alt_numbers)

    if not payload.reveal_only and selected_num is not None:
        log = FirstExamAnswerLog(
            user_id=user_id,
            question_id=question.id,
            selected_choice=selected_num,
            is_correct=is_correct,
            answered_at=datetime.now(UTC),
        )
        db.add(log)
        if commit_result:
            commit(db)

    alt_texts = [choices[num - 1] for num in alt_numbers]
    blank_result = BlankResult(
        blank_id=question.id,
        is_correct=is_correct,
        correct_answer=correct_text,
        alt_answers=alt_texts,
        explanation=question.explanation,
        images=[ResultImage(**image) for image in public_explanation_images(question)],
    )
    return AnswerResponse(
        results=[blank_result],
        is_correct=is_correct,
    )


def grade_answers(
    db: Session,
    user_id: int,
    payload: AnswerRequest,
    *,
    commit_result: bool = True,
    allow_mock_snapshot: bool = False,
    defer_self_assessment: bool = False,
    on_log_created: Callable[[AnswerLog], None] | None = None,
) -> AnswerResponse:
    if payload.exam_type == "first":
        return grade_first_exam_answer(db, user_id, payload, commit_result=commit_result)
    question = db.get(Question, payload.question_id)
    if question is None or question.deleted_at is not None:
        raise HTTPException(
            404, "問題が見つかりません。出題条件の選択に戻り、問題を選び直してください。"
        )
    if payload.mock_exam_id is not None and not allow_mock_snapshot:
        require_mock_exam_question(db, payload.mock_exam_id, question.question_id)
    # 模擬試験の記述問題は、その模擬試験の採点者が判定するまで正誤を決めない（F34）
    pending = (
        payload.mock_exam_id is not None or defer_self_assessment
    ) and question.question_type in SELF_ASSESSED_TYPES
    statement = select(Blank).where(
        Blank.question_id == payload.question_id, Blank.archived.is_(False)
    )
    if payload.sub_question_number is not None:
        sub = db.scalar(
            select(SubQuestion).where(
                SubQuestion.question_id == payload.question_id,
                SubQuestion.number == payload.sub_question_number,
            )
        )
        if sub is None:
            raise HTTPException(404, "小問が見つかりません。問題を開き直してから回答してください。")
        # 小問ごとに答えるときは、ほかの小問の空欄を無解答として記録しない
        statement = statement.where(Blank.sub_question_id == sub.sub_question_id)
    blanks = db.scalars(statement.order_by(Blank.blank_id)).all()
    values = {answer.blank_id: answer.answer for answer in payload.answers}
    judged = {a.blank_id: a.self_judged for a in payload.answers if a.self_judged is not None}
    if (payload.reveal_only or judged) and question.question_type not in SELF_ASSESSED_TYPES:
        raise HTTPException(
            400, "この問題は自己採点できません。問題を開き直してから回答してください。"
        )
    if judged and judged.keys() != values.keys():
        raise HTTPException(400, "自己採点の結果を、回答した空欄すべてに付けてください。")
    ids = {blank.blank_id for blank in blanks}
    if not blanks or not values.keys() <= ids:
        raise HTTPException(
            400, "回答する空欄が現在の問題と一致しません。問題を開き直してから回答してください。"
        )
    if payload.submitted_only:
        if not values:
            raise HTTPException(400, "回答する空欄を1つ以上指定してください。")
        blanks = [blank for blank in blanks if blank.blank_id in values]
    choice_ids = set(db.scalars(select(Choice.blank_id).where(Choice.blank_id.in_(ids))))
    alternatives: dict[int, list[str]] = {}
    for record in db.scalars(
        select(AltAnswer)
        .where(AltAnswer.blank_id.in_(ids))
        .order_by(AltAnswer.blank_id, AltAnswer.alt_answer_id)
    ):
        alternatives.setdefault(record.blank_id, []).append(record.text)
    explanations: dict[int, str] = {}
    for record in db.scalars(
        select(Explanation)
        .where(Explanation.blank_id.in_(ids))
        .order_by(Explanation.updated_at.desc(), Explanation.explanation_id.desc())
    ):
        explanations.setdefault(record.blank_id, record.body)
    images: dict[int, list[ResultImage]] = {}
    for record in db.scalars(
        select(BlankImage)
        .where(BlankImage.blank_id.in_(ids))
        .order_by(BlankImage.blank_id, BlankImage.blank_image_id)
    ):
        images.setdefault(record.blank_id, []).append(
            ResultImage(
                label=record.label,
                url=blank_image_url(record.blank_image_id),
                purpose=record.purpose,
            )
        )
    now = datetime.now(UTC)
    results = []
    for blank in blanks:
        answer = values.get(blank.blank_id, "")
        if blank.blank_id in choice_ids:
            correct = bool(answer.strip()) and answer in {
                blank.correct_answer,
                *alternatives.get(blank.blank_id, []),
            }
        elif pending:
            correct = None
        elif blank.blank_id in judged:
            correct = judged[blank.blank_id]
        else:
            normalized = normalize_answer(answer)
            correct = bool(normalized) and normalized in {
                normalize_answer(candidate)
                for candidate in [blank.correct_answer, *alternatives.get(blank.blank_id, [])]
            }
        if not payload.reveal_only:
            log = AnswerLog(
                user_id=user_id,
                blank_id=blank.blank_id,
                answer=answer,
                is_correct=correct,
                answered_at=now,
                mock_exam_id=payload.mock_exam_id,
            )
            db.add(log)
            if on_log_created is not None:
                db.flush()
                on_log_created(log)
        results.append(
            BlankResult(
                blank_id=blank.blank_id,
                is_correct=correct,
                correct_answer=blank.correct_answer,
                alt_answers=alternatives.get(blank.blank_id, []),
                explanation=explanations.get(blank.blank_id),
                images=images.get(blank.blank_id, []),
            )
        )
    if not payload.reveal_only and commit_result:
        commit(db)
    return AnswerResponse(
        results=results, is_correct=all(result.is_correct is True for result in results)
    )


def require_mock_exam_question(db: Session, mock_exam_id: int, question_id: int) -> None:
    """公開している模擬試験の、その模擬試験に入っている大問にだけ答えられる。"""
    exam = db.get(MockExam, mock_exam_id)
    if exam is None or not exam.is_published:
        raise HTTPException(404, "模擬試験が見つかりません。")
    if exam.source_mock_exam_id is not None:
        raise HTTPException(422, "お知らせの模擬試験は受験画面から回答してください。")
    if db.get(MockExamQuestion, {"mock_exam_id": mock_exam_id, "question_id": question_id}) is None:
        raise HTTPException(400, "この問題は、この模擬試験に入っていません。")
