"""経験記述のフォーマットと答え（F35）。答えを見られるのは本人と管理者だけ。"""

import json
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.models import ExperienceAnswer, ExperienceFormat, MockExam, PeerReview, User
from app.schemas.experience import MAX_ANSWER_CHARS, ExperienceAnswerInput, ExperienceFormatInput
from app.services.database import SAVE_CONFLICT_MESSAGE, commit, utc

FORMAT_NOT_FOUND = "経験記述のフォーマットが見つかりません。"
ANSWER_NOT_FOUND = "経験記述の答えが見つかりません。"


def sections_of(record: ExperienceFormat) -> list[dict]:
    try:
        sections = json.loads(record.prompt_config).get("sections", [])
    except (ValueError, AttributeError):
        sections = []
    return sections if isinstance(sections, list) else []


def document_of(record: ExperienceFormat) -> dict | None:
    try:
        document = json.loads(record.prompt_config).get("document")
    except (ValueError, AttributeError):
        return None
    return document if isinstance(document, dict) else None


def answers_of(record: ExperienceAnswer) -> list[str]:
    try:
        answers = json.loads(record.content).get("answers", [])
    except (ValueError, AttributeError):
        answers = []
    return [str(answer) for answer in answers] if isinstance(answers, list) else []


def require_unchanged(record, expected: datetime | None) -> None:
    """編集画面を開いたあとに、ほかの人（別のタブ）が保存していたら上書きしない。"""
    if expected is not None and utc(record.updated_at) != utc(expected):
        raise HTTPException(409, SAVE_CONFLICT_MESSAGE)


def public_format(record: ExperienceFormat, answer_count: int | None = None):
    result = {
        "experience_format_id": record.experience_format_id,
        "title": record.title,
        "grade": record.grade,
        "sections": sections_of(record),
        "document": document_of(record),
        "is_active": record.is_active,
        "updated_at": utc(record.updated_at),
    }
    if answer_count is not None:
        result["answer_count"] = answer_count
    return result


def _snapshot_format(record):
    try:
        config = json.loads(record.prompt_config)
        return bool(config.get("source_question_id") or config.get("source_attempt_id"))
    except (ValueError, AttributeError, TypeError):
        return False


def list_formats(db: Session, *, active_only: bool):
    statement = select(ExperienceFormat).order_by(
        ExperienceFormat.grade, ExperienceFormat.experience_format_id
    )
    if active_only:
        return [
            public_format(record)
            for record in db.scalars(statement.where(ExperienceFormat.is_active.is_(True)))
        ]
    counts = dict(
        db.execute(
            select(ExperienceAnswer.experience_format_id, func.count()).group_by(
                ExperienceAnswer.experience_format_id
            )
        ).all()
    )
    return [
        public_format(record, counts.get(record.experience_format_id, 0))
        for record in db.scalars(statement)
        if not _snapshot_format(record)
    ]


def save_format(db: Session, payload: ExperienceFormatInput, format_id: int | None = None):
    now = datetime.now(UTC)
    if format_id is None:
        record = ExperienceFormat(created_at=now)
        db.add(record)
    else:
        record = db.get(ExperienceFormat, format_id)
        if record is None:
            raise HTTPException(404, FORMAT_NOT_FOUND)
        if _snapshot_format(record):
            raise HTTPException(400, "解答時点の問題を保持するフォーマットは変更できません。")
        require_unchanged(record, payload.expected_updated_at)
        if len(payload.sections) != len(sections_of(record)) and db.scalar(
            select(func.count())
            .select_from(ExperienceAnswer)
            .where(ExperienceAnswer.experience_format_id == format_id)
        ):
            raise HTTPException(
                400,
                "回答があるフォーマットの欄数は変更できません。新しいフォーマットとして登録してください。",
            )
    record.title = payload.title
    record.grade = payload.grade
    config = {
        "sections": [
            {
                key: value
                for key, value in section.model_dump().items()
                if key != "group" or value is not None
            }
            for section in payload.sections
        ]
    }
    if "document" in payload.model_fields_set:
        if payload.document is not None:
            config["document"] = payload.document.model_dump()
    elif record.prompt_config and document_of(record):
        config["document"] = document_of(record)
    record.prompt_config = json.dumps(config, ensure_ascii=False)
    record.is_active = payload.is_active
    if record.updated_at and now <= utc(record.updated_at):
        now = utc(record.updated_at) + timedelta(microseconds=1000)
    record.updated_at = now
    commit(db)
    return public_format(record)


def delete_format(db: Session, format_id: int) -> None:
    record = db.get(ExperienceFormat, format_id)
    if record is None:
        raise HTTPException(404, FORMAT_NOT_FOUND)
    # 消すと書いた答えも一緒に消えるので、答えがあるものは「学習者に出さない」にしてもらう
    if db.scalar(
        select(func.count())
        .select_from(ExperienceAnswer)
        .where(ExperienceAnswer.experience_format_id == format_id)
    ):
        raise HTTPException(
            400,
            "このフォーマットで書かれた答えがあるため削除できません。"
            "「学習者に出す」を外してください。",
        )
    db.delete(record)
    commit(db)


def public_answer(record: ExperienceAnswer, form: ExperienceFormat, review: PeerReview | None):
    from app.services.experience_questions import public_metadata

    return {
        **public_metadata(record),
        "experience_answer_id": record.experience_answer_id,
        "user_id": record.user_id,
        "experience_format_id": record.experience_format_id,
        "title": form.title,
        "grade": form.grade,
        "sections": sections_of(form),
        "document": document_of(form),
        "answers": answers_of(record),
        "mock_exam_id": record.mock_exam_id,
        # 模擬試験の答えに採点者がつけた判定（F34）。まだなら空
        "peer_review": (
            {
                "is_correct": review.is_correct,
                "comment": review.comment,
                "reviewed_at": utc(review.reviewed_at),
            }
            if review
            else None
        ),
        "created_at": utc(record.created_at),
        "updated_at": utc(record.updated_at),
    }


def answer_rows(db: Session, user_id: int, page: int, per_page: int):
    source = select(ExperienceAnswer).where(ExperienceAnswer.user_id == user_id)
    total = db.scalar(select(func.count()).select_from(source.subquery()))
    rows = db.execute(
        select(ExperienceAnswer, ExperienceFormat, PeerReview)
        .join(ExperienceFormat)
        .outerjoin(
            PeerReview,
            PeerReview.experience_answer_id == ExperienceAnswer.experience_answer_id,
        )
        .where(ExperienceAnswer.user_id == user_id)
        .order_by(ExperienceAnswer.updated_at.desc(), ExperienceAnswer.experience_answer_id.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    ).all()
    return {
        "items": [public_answer(record, form, review) for record, form, review in rows],
        "total": total,
        "page": page,
        "per_page": per_page,
    }


def learner_experience_answers(db: Session, user_id: int, page: int, per_page: int):
    """管理者が成績確認で見る、1人の経験記述の答え。"""
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise HTTPException(404, "ユーザが見つかりません。")
    return {"user_id": user_id, "name": user.name, **answer_rows(db, user_id, page, per_page)}


def own_answer(db: Session, user_id: int, answer_id: int):
    record = db.get(ExperienceAnswer, answer_id)
    # 他人の答えは、あるかどうかも教えない
    if record is None or record.user_id != user_id:
        raise HTTPException(404, ANSWER_NOT_FOUND)
    return record


def get_own_answer(db: Session, user_id: int, answer_id: int):
    record = own_answer(db, user_id, answer_id)
    review = db.scalar(select(PeerReview).where(PeerReview.experience_answer_id == answer_id))
    return public_answer(record, db.get(ExperienceFormat, record.experience_format_id), review)


def save_answer(
    db: Session, user_id: int, payload: ExperienceAnswerInput, answer_id: int | None = None
):
    if payload.mock_exam_id is not None:
        exam = db.get(MockExam, payload.mock_exam_id)
        if exam is not None and exam.source_mock_exam_id is not None:
            raise HTTPException(422, "お知らせの模擬試験は受験画面から回答してください。")
    form = db.get(ExperienceFormat, payload.experience_format_id)
    now = datetime.now(UTC)
    if answer_id is None:
        if form is None or not form.is_active:
            raise HTTPException(404, FORMAT_NOT_FOUND)
        if payload.mock_exam_id is not None and db.get(MockExam, payload.mock_exam_id) is None:
            raise HTTPException(404, "模擬試験が見つかりません。")
        record = ExperienceAnswer(
            user_id=user_id,
            experience_format_id=form.experience_format_id,
            mock_exam_id=payload.mock_exam_id,
            created_at=now,
        )
        db.add(record)
    else:
        record = own_answer(db, user_id, answer_id)
        # 書き直しでフォーマットや模擬試験は変えない（判定と答えがずれないように）
        if (
            payload.experience_format_id != record.experience_format_id
            or payload.mock_exam_id != record.mock_exam_id
        ):
            raise HTTPException(400, "フォーマットや模擬試験は変えられません。")
        if db.scalar(select(PeerReview).where(PeerReview.experience_answer_id == answer_id)):
            raise HTTPException(400, "採点者が判定した答えは書き直せません。")
        from app.services.experience_questions import content_of

        if content_of(record).get("review_requested_at"):
            raise HTTPException(
                409, "採点依頼済みの解答は書き直せません。新しい解答として保存してください。"
            )
        require_unchanged(record, payload.expected_updated_at)
        form = db.get(ExperienceFormat, record.experience_format_id)
    sections = sections_of(form)
    if len(payload.answers) != len(sections):
        raise HTTPException(400, "フォーマットの欄の数と、答えの数が合いません。")
    for section, answer in zip(sections, payload.answers, strict=True):
        limit = section.get("max_chars") or MAX_ANSWER_CHARS
        if len(answer) > limit:
            raise HTTPException(400, f"「{section.get('label', '')}」は{limit}文字までです。")
    if not any(answer.strip() for answer in payload.answers):
        raise HTTPException(400, "どこか1つは書いてください。")
    original_content = json.loads(record.content) if record.content else {}
    base_content = (
        {"review_request_mode": "explicit", "review_requested_at": None, **original_content}
        if record.mock_exam_id is None
        else original_content
    )
    content = json.dumps({**base_content, "answers": payload.answers}, ensure_ascii=False)
    if answer_id is not None and base_content.get("review_request_mode") == "explicit":
        # 採点依頼との競合でも、依頼済みの内容を古い編集画面から上書きしない。
        changed = db.execute(
            update(ExperienceAnswer)
            .where(
                ExperienceAnswer.experience_answer_id == answer_id,
                ExperienceAnswer.content == record.content,
                ExperienceAnswer.updated_at == record.updated_at,
                ~select(PeerReview.peer_review_id)
                .where(PeerReview.experience_answer_id == answer_id)
                .exists(),
            )
            .values(content=content, updated_at=now)
            .execution_options(synchronize_session=False)
        )
        if changed.rowcount != 1:
            db.rollback()
            raise HTTPException(409, SAVE_CONFLICT_MESSAGE)
        commit(db)
        db.refresh(record)
    else:
        record.content = content
        record.updated_at = now
        commit(db)
    return public_answer(record, form, None)
