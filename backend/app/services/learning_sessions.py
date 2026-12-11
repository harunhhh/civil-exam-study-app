"""小問単位の出題と再開状態をサーバーで確定する。"""

import hashlib
import json
from dataclasses import asdict
from datetime import UTC, datetime
from random import SystemRandom
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.db.quiz import DatabaseQuestionRepository
from app.models import FirstExamQuestion, LearningSession, Question, User
from app.schemas.answers import AnswerRequest, BlankAnswer
from app.schemas.learning_session import (
    LearningCommand,
    LearningResponse,
    LearningReview,
    LearningStart,
    LearningState,
)
from app.schemas.quiz import QuizQuestion, QuizRequest
from app.services.announcement_learning import capture_linked_answer, finish_linked_run
from app.services.answers import SELF_ASSESSED_TYPES, grade_answers
from app.services.database import commit, flush, utc
from app.services.quiz import _to_public_question

CONFLICT = "別の画面で学習が更新されました。ホームに戻り「前回の続き」から開き直してください。"


def digest(value) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()


def fingerprints(db: Session, records) -> dict:
    # 一覧全体の版を1回で読み、入力保存のたびに大問数分のSELECTを発行しない。
    second_ids = [q.id for q in records if getattr(q, "exam_type", "second") == "second"]
    first_ids = [q.id for q in records if getattr(q, "exam_type", "second") == "first"]
    versions = {}
    if second_ids:
        versions.update(
            dict(
                db.execute(
                    select(Question.question_id, Question.version).where(
                        Question.question_id.in_(second_ids)
                    )
                ).all()
            )
        )
    # 旧セッションの問題ハッシュを維持し、別解は新規学習から補助キーで記録する。
    first_alternatives = {}
    if first_ids:
        versions.update({qid: 1 for qid in first_ids})
        first_alternatives = {
            f"first_alt:{qid}": digest(alternatives or "")
            for qid, alternatives in db.execute(
                select(FirstExamQuestion.id, FirstExamQuestion.alt_choices).where(
                    FirstExamQuestion.id.in_(first_ids)
                )
            )
        }

    def question_data(question):
        data = asdict(question)
        for blank in data["blanks"]:
            if not blank.get("choice_images"):
                blank.pop("choice_images", None)
        return data

    hashes = {
        str(q.id): digest({"question": question_data(q), "version": versions.get(q.id, 1)})
        for q in records
        if q.id in versions
    }
    return {**hashes, **first_alternatives}


def expand_questions(questions: list[QuizQuestion]) -> list[QuizQuestion]:
    """既存singleAnswerQuestionsと同じ小問単位に分ける。共通空欄も保持する。"""
    result = []
    for question in questions:
        numbers = {sub.number for sub in question.sub_questions}
        common = [b for b in question.blanks if b.sub_question_number not in numbers]
        if common:
            result.append(
                question.model_copy(
                    update={
                        "blanks": common,
                        "images": [i for i in question.images if i.sub_question_number is None],
                    }
                )
            )
        for sub in question.sub_questions:
            blanks = [
                b
                for b in question.blanks
                if b.sub_question_number == sub.number
                or (
                    b.sub_question_number is not None
                    and b.label
                    and f"{{{{{b.label}}}}}" in sub.text
                )
            ]
            if blanks:
                result.append(
                    question.model_copy(
                        update={
                            "blanks": blanks,
                            "sub_questions": [sub],
                            "images": [
                                i
                                for i in question.images
                                if i.sub_question_number in (None, sub.number)
                            ],
                        }
                    )
                )
    return result


def unavailable(db: Session, record: LearningSession) -> list[int]:
    first_ids = [
        q["question_id"] for q in record.state["questions"] if q.get("exam_type") == "first"
    ]
    second_ids = [
        q["question_id"] for q in record.state["questions"] if q.get("exam_type") != "first"
    ]
    current = []
    if second_ids:
        current.extend(
            DatabaseQuestionRepository(db).find_candidates(record.grade, [], [], second_ids)
        )
    if first_ids:
        current.extend(
            DatabaseQuestionRepository(db).find_first_exam_candidates(
                record.grade, [], [], first_ids
            )
        )
    current_hashes = fingerprints(db, current)
    return [
        index
        for index, question in enumerate(record.state["questions"])
        if str(question["question_id"]) not in record.fingerprints
        or current_hashes.get(str(question["question_id"]))
        != record.fingerprints[str(question["question_id"])]
        or (
            # 旧保存には別解の元値がないため、推測で変更扱いにしない。
            question.get("exam_type") == "first"
            and f"first_alt:{question['question_id']}" in record.fingerprints
            and current_hashes.get(f"first_alt:{question['question_id']}")
            != record.fingerprints[f"first_alt:{question['question_id']}"]
        )
    ]


def response(db: Session, record: LearningSession) -> LearningResponse:
    return LearningResponse(
        **{**record.state, "unavailable": unavailable(db, record)},
        session_id=record.session_id,
        version=record.version,
        # SQLite から読むと時差が落ちるので、UTC を付けて返す（画面が日本時間に直せるように）
        updated_at=utc(record.updated_at),
    )


def start_learning(db: Session, user_id: int, start: LearningStart) -> LearningResponse:
    rng = SystemRandom()
    years = start.years if start.mode in {"year", "random"} else []
    if start.mode == "year" and not years:
        years = [start.year]
    request = QuizRequest(
        grade=start.grade,
        years=years,
        fields=[start.field] if start.mode == "field" else [],
        subfield_ids=[start.subfieldId] if start.mode == "field" and start.subfieldId else [],
        mode="year_order"
        if start.mode == "year"
        else "wrong_only"
        if start.mode == "wrong"
        else "random",
        count=min(start.count or 50, 50),
        exam_type=start.examType or "second",
        period=start.period,
        question_types=[start.questionType]
        if start.questionType
        else (
            ["choice"] if start.examType == "first" else ["fill_in", "short_answer", "correction"]
        ),
    )
    records = DatabaseQuestionRepository(db).sample_candidates(request, rng, user_id)
    questions = expand_questions([_to_public_question(q, rng) for q in records])
    if start.mode == "random":
        rng.shuffle(questions)
    if start.count is not None:
        questions = questions[: start.count]
    if not questions:
        raise HTTPException(404, "条件に合う問題がありません。")
    state = LearningState(start=start, questions=questions).model_dump(mode="json")
    # 同時の開始でも利用者×級の行は1つ。新しいIDにより旧タブからの更新を拒否する。
    values = {
        "session_id": str(uuid4()),
        "user_id": user_id,
        "grade": start.grade,
        "state": state,
        "fingerprints": fingerprints(
            db, [q for q in records if q.id in {unit.question_id for unit in questions}]
        ),
        "version": 1,
        "updated_at": datetime.now(UTC),
        "last_operation": None,
        "last_payload": None,
    }
    statement = insert(LearningSession).values(**values)
    db.execute(statement.on_conflict_do_update(index_elements=["user_id", "grade"], set_=values))
    commit(db)
    return response(db, db.get(LearningSession, values["session_id"]))


def latest_learning(db: Session, user_id: int, grade: int) -> LearningResponse | None:
    record = db.scalar(
        select(LearningSession).where(
            LearningSession.user_id == user_id, LearningSession.grade == grade
        )
    )
    if record is None or record.state["completed"]:
        return None
    return response(db, record)


def advance(state: LearningState) -> None:
    if state.index + 1 == len(state.questions):
        state.completed = True
    else:
        state.index += 1
        state.answers = {}
        state.results = None
        state.reference = None


def is_self_assessed_unit(question: QuizQuestion) -> bool:
    """自由記述を含む自己採点形式を対象にする。混在する選択式の空欄は採点時に自動判定する。"""
    return (
        not getattr(question, "peer_review_required", False)
        and question.question_type in SELF_ASSESSED_TYPES
        and any(not blank.choices for blank in question.blanks)
    )


def update_learning(
    db: Session, user_id: int, session_id: str, payload: LearningCommand
) -> LearningResponse:
    record = db.get(LearningSession, session_id)
    if record is None or record.user_id != user_id:
        raise HTTPException(404, "保存した学習が見つかりません。ホームから開き直してください。")
    payload_hash = digest(payload.model_dump(mode="json", exclude={"version"}))
    if record.last_operation == str(payload.operation_id):
        if record.last_payload != payload_hash:
            raise HTTPException(409, CONFLICT)
        return response(db, record)
    if record.version != payload.version:
        raise HTTPException(409, CONFLICT)
    state = LearningState.model_validate(record.state)
    if state.completed or state.index != payload.index:
        raise HTTPException(409, CONFLICT)
    question = state.questions[state.index]
    ids = {b.blank_id for b in question.blanks}
    if not payload.answers.keys() <= ids:
        raise HTTPException(400, "回答する空欄が出題と一致しません。")
    # 最初に楽観ロックを確定し、SQLiteの書き込みロック内で問題確認・採点する。
    # 採点だけ成功して進捗が失われないよう、このflushからcommitまで同一トランザクション。
    record.updated_at = datetime.now(UTC)
    record.last_operation = str(payload.operation_id)
    record.last_payload = payload_hash
    record.version += 1
    flush(db)
    changed = state.index in unavailable(db, record)
    if payload.action == "skip":
        if not changed:
            raise HTTPException(400, "変更・削除された問題だけをとばせます。")
        advance(state)
    elif payload.action == "next":
        if state.results is None:
            raise HTTPException(409, "回答を確定してから次へ進んでください。")
        advance(state)
    else:
        if changed:
            raise HTTPException(400, "問題が変更または削除されました。この問題をとばしてください。")
        if state.results is not None:
            raise HTTPException(409, CONFLICT)
        if payload.action == "draft":
            if state.reference is not None and payload.answers != state.answers:
                raise HTTPException(409, CONFLICT)
            state.answers = payload.answers
        else:
            from app.services.announcement_reviewers import assign_answer, current_assignment

            marker = record.fingerprints.get("_announcement", {})
            notice_id = marker.get("announcement_id")
            setting = current_assignment(db, notice_id, user_id)
            expected_peer = (
                setting is not None
                and question.question_type == "short_answer"
                and any(not blank.choices for blank in question.blanks)
            )
            actor = db.get(User, user_id)
            expected_peer = expected_peer and actor.role == "learner"
            if getattr(question, "peer_review_required", False) != expected_peer:
                raise HTTPException(
                    409, "採点ペアの設定が変わりました。お知らせから問題を開き直してください。"
                )
            log_ids = {}

            def record_log(log):
                log_ids[str(log.blank_id)] = log.answer_log_id
                assign_answer(db, notice_id, record.session_id, setting, log)

            self_assessed = is_self_assessed_unit(question)
            if (payload.action == "answer" and self_assessed) or (
                payload.action in {"reveal", "judge"} and not self_assessed
            ):
                raise HTTPException(400, "この問題の回答方法が一致しません。")
            if payload.action == "judge" and (
                state.reference is None or state.answers != payload.answers
            ):
                raise HTTPException(409, "答えを確認してから自己採点してください。")
            state.answers = {key: payload.answers.get(key, "") for key in ids}
            graded = grade_answers(
                db,
                user_id,
                AnswerRequest(
                    question_id=question.question_id,
                    submitted_only=True,
                    reveal_only=payload.action == "reveal",
                    exam_type=getattr(question, "exam_type", "second"),
                    answers=[
                        BlankAnswer(
                            blank_id=key,
                            answer=value,
                            self_judged=payload.self_judged,
                        )
                        for key, value in state.answers.items()
                    ],
                ),
                commit_result=False,
                defer_self_assessment=expected_peer,
                on_log_created=record_log if expected_peer else None,
            )
            if payload.action == "reveal":
                state.reference = graded.results
            else:
                capture_linked_answer(
                    db, record, question, state.answers, graded.results, state.index, log_ids
                )
                state.results = graded.results
                state.review[state.index] = LearningReview(
                    answers=dict(state.answers),
                    results=graded.results,
                )
                state.reference = None
                state.score.correct += sum(r.is_correct is True for r in graded.results)
                state.score.answered += len(graded.results)
                if payload.action == "judge":
                    advance(state)
    record.state = state.model_dump(mode="json")
    finish_linked_run(db, record, state)
    commit(db)
    return response(db, record)
