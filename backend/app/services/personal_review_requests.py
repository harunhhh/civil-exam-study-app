"""個人模試の終了済み解答を、自己採点履歴とは別の採点依頼として保存する。"""

import json
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import func, select, true

from app.models import (
    AnswerLog,
    Blank,
    ExperienceAnswer,
    ExperienceFormat,
    MockExamAttempt,
    Question,
)
from app.services.answers import SELF_ASSESSED_TYPES
from app.services.database import commit, flush
from app.services.experience import document_of, sections_of


def requestable_units(row):
    if not row.finished_at or row.state.get("grading_mode") != "individual":
        return []
    return [
        u
        for u in row.state["units"]
        if u["kind"] == "experience"
        or (
            u.get("question")
            and u["question"].get("question_type") in SELF_ASSESSED_TYPES
            and any(not b.get("choices") for b in u["question"]["blanks"])
        )
    ]


def requested_short_answer():
    entries = func.json_each(MockExamAttempt.state, "$.review_request_log_ids").table_valued(
        "value"
    )
    return (
        select(1)
        .select_from(MockExamAttempt)
        .join(entries, true())
        .where(
            MockExamAttempt.user_id == AnswerLog.user_id,
            entries.c.value == AnswerLog.answer_log_id,
        )
        .correlate(AnswerLog)
        .exists()
    )


def request_titles(db, ids):
    if not ids:
        return {}
    entries = func.json_each(MockExamAttempt.state, "$.review_request_log_ids").table_valued(
        "value"
    )
    return dict(
        db.execute(
            select(entries.c.value, MockExamAttempt.state["title"].as_string())
            .select_from(MockExamAttempt)
            .join(entries, true())
            .where(entries.c.value.in_(ids))
        ).all()
    )


def request_timestamps(db, ids):
    if not ids:
        return {}
    entries = func.json_each(MockExamAttempt.state, "$.review_request_log_ids").table_valued(
        "value"
    )
    return dict(
        db.execute(
            select(
                entries.c.value,
                func.json_extract(MockExamAttempt.state, "$.grading_request.requested_at"),
            )
            .select_from(MockExamAttempt)
            .join(entries, true())
            .where(entries.c.value.in_(ids))
        ).all()
    )


def send_request(db, user_id, attempt_id, version):
    from app.services.mock_exam_attempts import get_attempt, public_attempt

    row = get_attempt(db, user_id, attempt_id)
    if row.state.get("grading_request"):
        return public_attempt(row)
    if row.version != version:
        raise HTTPException(409, "受験記録が更新されています。最新の画面で依頼してください。")
    units = requestable_units(row)
    if not units:
        raise HTTPException(400, "終了済みの個人模試に、管理者へ依頼できる記述解答がありません。")
    # 元問題と設問の対応が変わった場合、異なる設問へ解答を結び付けない。
    for unit in units:
        if unit["kind"] == "question":
            question = db.get(Question, unit["question"]["question_id"])
            expected = row.state["versions"].get(str(question.question_id)) if question else None
            if question is None or question.deleted_at or question.version != expected:
                raise HTTPException(
                    409,
                    "問題が更新されています。解答は保持されていますが、この記録からは採点依頼できません。",
                )
            for blank in unit["question"]["blanks"]:
                current = db.get(Blank, blank["blank_id"])
                if (
                    current is None
                    or current.archived
                    or current.question_id != question.question_id
                ):
                    raise HTTPException(
                        409, "設問が更新されています。最新の問題を確認してください。"
                    )
        else:
            old = unit["experience"]
            form = db.get(ExperienceFormat, old["experience_format_id"])
            if (
                form is None
                or sections_of(form) != old["sections"]
                or document_of(form) != old.get("document")
            ):
                raise HTTPException(
                    409, "経験記述の設問が更新されています。最新の問題を確認してください。"
                )
    row.version += 1
    flush(db)  # version条件で並行要求を一度だけ通す。以降のコピーも同じtransaction。
    now = datetime.now(UTC)
    short, experience = [], []
    for index, unit in enumerate(row.state["units"]):
        if unit not in units:
            continue
        answers = row.answers.get(str(index), {})
        if unit["kind"] == "question":
            for blank in unit["question"]["blanks"]:
                if blank.get("choices"):
                    continue
                record = AnswerLog(
                    user_id=user_id,
                    blank_id=blank["blank_id"],
                    answer=answers.get(str(blank["blank_id"]), ""),
                    is_correct=None,
                    mock_exam_id=None,
                    answered_at=now,
                )
                db.add(record)
                short.append(record)
        else:
            form = unit["experience"]
            original_form = db.get(ExperienceFormat, form["experience_format_id"])
            snapshot_form = ExperienceFormat(
                title=form["title"],
                grade=original_form.grade,
                is_active=False,
                prompt_config=json.dumps(
                    {
                        "source_attempt_id": row.attempt_id,
                        "sections": form["sections"],
                        "document": form.get("document"),
                    },
                    ensure_ascii=False,
                ),
                created_at=now,
                updated_at=now,
            )
            db.add(snapshot_form)
            flush(db)
            record = ExperienceAnswer(
                user_id=user_id,
                experience_format_id=snapshot_form.experience_format_id,
                mock_exam_id=None,
                content=json.dumps(
                    {
                        "answers": [answers.get(str(i), "") for i in range(len(form["sections"]))],
                        "review_request_mode": "explicit",
                        "review_requested_at": now.isoformat(),
                        "request_title": row.state["title"],
                    },
                    ensure_ascii=False,
                ),
                created_at=now,
                updated_at=now,
            )
            db.add(record)
            experience.append(record)
    flush(db)
    row.state = {
        **row.state,
        "review_request_log_ids": [
            *row.state.get("review_request_log_ids", []),
            *[r.answer_log_id for r in short],
        ],
        "grading_request": {
            "requested_at": now.isoformat(),
            "answer_log_ids": [r.answer_log_id for r in short],
            "experience_answer_ids": [r.experience_answer_id for r in experience],
        },
    }
    commit(db)
    return public_attempt(row)
