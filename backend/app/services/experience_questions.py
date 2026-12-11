"""登録された2級経験記述を保存し、本人が明示的に採点を依頼する。既存JSON列を使う。"""

import json
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select, update

from app.models import (
    Blank,
    ExperienceAnswer,
    ExperienceFormat,
    PeerReview,
    Question,
    QuestionImage,
    SubQuestion,
)
from app.services.database import commit, utc
from app.services.experience import get_own_answer, own_answer, require_unchanged


def content_of(record):
    try:
        value = json.loads(record.content)
    except (ValueError, TypeError):
        return {}
    return value if isinstance(value, dict) else {}


def explicitly_waiting(record):
    content = content_of(record)
    return content.get("review_request_mode") == "explicit" and not content.get(
        "review_requested_at"
    )


def public_metadata(record):
    content = content_of(record)
    return {
        key: content[key]
        for key in (
            "review_request_mode",
            "review_requested_at",
            "source_question",
            "problem_images",
        )
        if key in content
    }


def question_data(db, question):
    state = question.editor_state or {}
    formats = state.get("blank_formats") or {}
    sub_formats = state.get("formats") or {}
    subs = {
        s.sub_question_id: s
        for s in db.scalars(
            select(SubQuestion).where(SubQuestion.question_id == question.question_id)
        )
    }
    blanks = list(
        db.scalars(
            select(Blank)
            .where(Blank.question_id == question.question_id, Blank.archived.is_(False))
            .order_by(Blank.blank_id)
        )
    )
    chosen = []
    for blank in blanks:
        sub = subs.get(blank.sub_question_id)
        mode = formats.get(blank.label, sub_formats.get(str(sub.number if sub else 0)))
        if mode == "experience":
            chosen.append((blank, sub))
    if not chosen:
        return None
    return {
        "question_id": question.question_id,
        "version": question.version,
        "year": question.year,
        "number": question.number,
        "title": f"2級 {question.year}年度 問題{question.number}",
        "text": question.text,
        "sections": [
            {
                "label": f"小問{sub.number} {blank.label}" if sub else blank.label,
                "hint": sub.text if sub else "",
                "max_chars": 5000,
                "blank_id": blank.blank_id,
            }
            for blank, sub in chosen
        ],
        "images": [
            {
                "label": image.label,
                "url": f"/api/questions/{question.question_id}/images/{image.question_image_id}",
            }
            for image in db.scalars(
                select(QuestionImage)
                .where(QuestionImage.question_id == question.question_id)
                .order_by(QuestionImage.question_image_id)
            )
            if image.sub_question_number == 0
            or image.sub_question_number in {s.number for _, s in chosen if s}
        ],
    }


def available_questions(db, page, per_page):
    # 一覧は本文・画像を読まず、空欄と小問を一括取得して旧/新の形式指定を判定する。
    questions = list(
        db.scalars(
            select(Question)
            .where(
                Question.grade == 2,
                Question.deleted_at.is_(None),
                Question.question_type == "short_answer",
            )
            .order_by(Question.year.desc(), Question.number, Question.question_id)
        )
    )
    ids = [q.question_id for q in questions]
    subs = {
        s.sub_question_id: s.number
        for s in db.scalars(select(SubQuestion).where(SubQuestion.question_id.in_(ids)))
    }
    by_question = {}
    for blank in db.scalars(
        select(Blank).where(Blank.question_id.in_(ids), Blank.archived.is_(False))
    ):
        by_question.setdefault(blank.question_id, []).append(blank)
    candidates = []
    for question in questions:
        state = question.editor_state or {}
        formats, sub_formats = state.get("blank_formats") or {}, state.get("formats") or {}
        if any(
            formats.get(b.label, sub_formats.get(str(subs.get(b.sub_question_id, 0))))
            == "experience"
            for b in by_question.get(question.question_id, [])
        ):
            candidates.append(
                {
                    "question_id": question.question_id,
                    "version": question.version,
                    "year": question.year,
                    "number": question.number,
                    "title": f"2級 {question.year}年度 問題{question.number}",
                }
            )
    return {
        "items": candidates[(page - 1) * per_page : page * per_page],
        "total": len(candidates),
        "page": page,
        "per_page": per_page,
    }


def get_question(db, question_id):
    question = db.get(Question, question_id)
    data = (
        question_data(db, question)
        if question
        and question.grade == 2
        and question.deleted_at is None
        and question.question_type == "short_answer"
        else None
    )
    if not data:
        raise HTTPException(404, "この経験記述問題は見つからないか、公開されていません。")
    return data


def save_question_answer(db, user_id, payload):
    data = get_question(db, payload.question_id)
    if data["version"] != payload.expected_version:
        raise HTTPException(
            409, "問題が更新されています。入力を控えて最新の問題を確認してください。"
        )
    if len(payload.answers) != len(data["sections"]) or not any(
        value.strip() for value in payload.answers
    ):
        raise HTTPException(400, "設問の数に合う答えを入力し、少なくとも1欄を記入してください。")
    now = datetime.now(UTC)
    # 隠しフォーマットは解答時点の本文/設問を保持する。管理者の通常フォーマット一覧には出さない。
    form = ExperienceFormat(
        title=data["title"],
        grade="2",
        is_active=False,
        prompt_config=json.dumps(
            {
                "source_question_id": payload.question_id,
                "document": {"introduction": data["text"]},
                "sections": [
                    {k: v for k, v in s.items() if k != "blank_id"} for s in data["sections"]
                ],
            },
            ensure_ascii=False,
        ),
        created_at=now,
        updated_at=now,
    )
    db.add(form)
    db.flush()
    content = {
        "answers": payload.answers,
        "review_request_mode": "explicit",
        "review_requested_at": None,
        "source_question": {key: data[key] for key in ("question_id", "version", "year", "number")},
        "problem_images": data["images"],
    }
    answer = ExperienceAnswer(
        user_id=user_id,
        experience_format_id=form.experience_format_id,
        content=json.dumps(content, ensure_ascii=False),
        mock_exam_id=None,
        created_at=now,
        updated_at=now,
    )
    db.add(answer)
    commit(db)
    return get_own_answer(db, user_id, answer.experience_answer_id)


def request_review(db, user_id, answer_id, expected):
    answer = own_answer(db, user_id, answer_id)
    content = content_of(answer)
    if answer.mock_exam_id is not None or content.get("review_request_mode") not in (
        None,
        "explicit",
    ):
        raise HTTPException(400, "この解答は従来の採点方法で扱われます。")
    if content.get("review_requested_at"):
        return get_own_answer(db, user_id, answer_id)
    require_unchanged(answer, expected)
    if db.scalar(select(PeerReview).where(PeerReview.experience_answer_id == answer_id)):
        raise HTTPException(409, "この解答はすでに採点されています。")
    original = answer.content
    now = datetime.now(UTC)
    content["review_request_mode"] = "explicit"
    content["review_requested_at"] = utc(now).isoformat()
    changed = db.execute(
        update(ExperienceAnswer)
        .where(
            ExperienceAnswer.experience_answer_id == answer_id,
            ExperienceAnswer.content == original,
            ExperienceAnswer.updated_at == answer.updated_at,
        )
        .values(content=json.dumps(content, ensure_ascii=False), updated_at=now)
        .execution_options(synchronize_session=False)
    )
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(409, "解答が更新されています。最新の内容を確認してください。")
    commit(db)
    db.refresh(answer)
    return get_own_answer(db, user_id, answer_id)
