"""模試の受験開始・保存・終了。終了時に一度だけ回答を確定する。"""

import json
from datetime import UTC, datetime, timedelta
from random import SystemRandom
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import exists, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import object_session

from app.db.quiz import DatabaseQuestionRepository
from app.models import (
    AnswerLog,
    ExperienceAnswer,
    ExperienceFormat,
    FirstExamQuestion,
    MockExam,
    MockExamAttempt,
    PeerReview,
    Question,
)
from app.schemas.answers import AnswerRequest, BlankAnswer
from app.services.answers import grade_answers
from app.services.database import commit, flush, utc
from app.services.experience import document_of, sections_of
from app.services.first_exam_mock_sources import attempt_question, fingerprint
from app.services.learning_sessions import expand_questions
from app.services.mock_exams import MockExamStore
from app.services.notice_mock_deliveries import delivery_exam, require_delivery_access
from app.services.quiz import _to_public_question


def compute_score_summary(units, review, *, log_verdicts=None, exp_verdicts=None):
    review_by_blank = {}
    for entry in review or []:
        for r in entry.get("results", []):
            review_by_blank[r.get("blank_id")] = r.get("is_correct")

    total_items = 0
    correct_items = 0
    graded_items = 0
    for unit in units or []:
        if unit.get("kind") == "question" and unit.get("question"):
            for blank in unit["question"].get("blanks", []):
                bid = blank.get("blank_id")
                total_items += 1
                is_corr = review_by_blank.get(bid)
                if is_corr is None and log_verdicts is not None:
                    is_corr = log_verdicts.get(bid)
                if is_corr is True:
                    correct_items += 1
                    graded_items += 1
                elif is_corr is False:
                    graded_items += 1
        elif unit.get("first_exam_question_id"):
            qid = unit.get("first_exam_question_id")
            total_items += 1
            is_corr = review_by_blank.get(qid)
            if is_corr is True:
                correct_items += 1
                graded_items += 1
            elif is_corr is False:
                graded_items += 1
        elif (
            unit.get("kind") == "experience" and unit.get("experience") and exp_verdicts is not None
        ):
            fid = unit["experience"].get("experience_format_id")
            total_items += 1
            is_corr = exp_verdicts.get(fid)
            if is_corr is True:
                correct_items += 1
                graded_items += 1
            elif is_corr is False:
                graded_items += 1

    if total_items == 0:
        return None

    percentage = round((correct_items / total_items) * 100, 1)
    score = round((correct_items / total_items) * 100)
    return {
        "total_items": total_items,
        "correct_items": correct_items,
        "graded_items": graded_items,
        "score": score,
        "max_score": 100,
        "percentage": percentage,
        "is_all_graded": graded_items == total_items,
    }


def _peer_verdicts_for_attempt(db, row):
    if (
        db is None
        or not row.finished_at
        or row.purpose == "personal"
        or row.state.get("grading_mode") == "individual"
    ):
        return None, None
    log_verdicts = {}
    for log, review in db.execute(
        select(AnswerLog, PeerReview)
        .outerjoin(PeerReview, PeerReview.answer_log_id == AnswerLog.answer_log_id)
        .where(
            AnswerLog.mock_exam_id == row.mock_exam_id,
            AnswerLog.user_id == row.user_id,
        )
        .order_by(AnswerLog.answer_log_id)
    ):
        log_verdicts[log.blank_id] = review.is_correct if review is not None else log.is_correct
    exp_verdicts = {}
    for ans, review in db.execute(
        select(ExperienceAnswer, PeerReview)
        .outerjoin(
            PeerReview,
            PeerReview.experience_answer_id == ExperienceAnswer.experience_answer_id,
        )
        .where(
            ExperienceAnswer.mock_exam_id == row.mock_exam_id,
            ExperienceAnswer.user_id == row.user_id,
        )
        .order_by(ExperienceAnswer.experience_answer_id)
    ):
        exp_verdicts[ans.experience_format_id] = review.is_correct if review is not None else None
    return log_verdicts, exp_verdicts


def public_attempt(row, db=None):
    from app.services.personal_review_requests import requestable_units

    session = db or object_session(row)
    review = (
        row.state.get("review", [])
        if row.finished_at
        and (row.state.get("grading_mode") == "individual" or row.state.get("first_versions"))
        else []
    )
    log_verdicts, exp_verdicts = _peer_verdicts_for_attempt(session, row)
    score_summary = (
        compute_score_summary(
            row.state.get("units", []),
            review,
            log_verdicts=log_verdicts,
            exp_verdicts=exp_verdicts,
        )
        if row.finished_at
        else None
    )
    return {
        "grading_mode": row.state.get("grading_mode", "peer"),
        "review_request_available": bool(requestable_units(row)),
        "grading_request": (
            {"requested_at": row.state["grading_request"]["requested_at"]}
            if row.state.get("grading_request")
            else None
        ),
        "review": review,
        "score_summary": score_summary,
        "attempt_id": row.attempt_id,
        "mock_exam_id": row.mock_exam_id,
        "title": row.state["title"],
        "section_key": row.section_key,
        "units": row.state["units"],
        "answers": row.answers,
        "started_at": utc(row.started_at),
        "expires_at": utc(row.expires_at),
        "finished_at": utc(row.finished_at) if row.finished_at else None,
        "version": row.version,
    }


def get_attempt(db, user_id, attempt_id):
    row = db.get(MockExamAttempt, attempt_id)
    if row is None or row.user_id != user_id:
        raise HTTPException(404, "受験記録が見つかりません。")
    return row


def public_exams(db, user_id, individual=False, assigned_only=False, include_expired=False):
    attempts = {
        (row.mock_exam_id, row.section_key): row
        for row in db.scalars(
            select(MockExamAttempt).where(
                MockExamAttempt.user_id == user_id,
                MockExamAttempt.purpose == ("personal" if individual else "assigned"),
            )
        )
    }
    result = []
    query = select(MockExam).where(MockExam.is_published.is_(True))
    delivery = {}
    if assigned_only:
        from app.models import Announcement
        from app.services.announcement_delivery import publish_due

        now = datetime.now(UTC)
        publish_due(db, now)
        notices = list(
            db.scalars(
                select(Announcement).where(
                    Announcement.deleted_at.is_(None),
                    Announcement.published_at.is_not(None),
                    (Announcement.starts_at.is_(None) | (Announcement.starts_at <= now)),
                    True
                    if include_expired
                    else (Announcement.expires_at.is_(None) | (Announcement.expires_at > now)),
                )
            )
        )
        from app.services.announcements import AnnouncementStore

        grouped = {}
        for notice in notices:
            for exam_id in AnnouncementStore(db).mock_exam_ids(notice):
                scoped = delivery_exam(db, notice.announcement_id, exam_id)
                grouped.setdefault(scoped.mock_exam_id if scoped else exam_id, []).append(notice)
        for exam_id, rows in grouped.items():
            active = [row for row in rows if row.expires_at is None or utc(row.expires_at) > now]
            selected = active or rows
            expires = (
                None
                if any(row.expires_at is None for row in selected)
                else max(utc(row.expires_at) for row in selected)
            )
            delivery[exam_id] = {
                "delivery_status": "active" if active else "expired",
                "delivery_expires_at": utc(expires) if expires else None,
            }
        query = query.where(MockExam.mock_exam_id.in_(grouped))
    visible = []
    for exam in db.scalars(query.order_by(MockExam.mock_exam_id.desc())):
        if exam.source_mock_exam_id is not None:
            if individual:
                continue
            try:
                require_delivery_access(db, exam, user_id, include_expired=include_expired)
            except HTTPException:
                continue
        visible.append(exam)
    # 模擬試験ごとに問題・セクション・項目を SELECT しないよう、出す分をまとめて読む
    store = MockExamStore(db)
    store.preload(visible)
    for exam in visible:
        data = store.public(exam)
        result.append(
            {
                "mock_exam_id": exam.mock_exam_id,
                "announcement_id": exam.announcement_id,
                "source_mock_exam_id": exam.source_mock_exam_id,
                "legacy_exam_id": exam.source_mock_exam_id
                if exam.source_mock_exam_id is not None
                and any(key[0] == exam.source_mock_exam_id for key in attempts)
                else None,
                **delivery.get(exam.mock_exam_id, {}),
                "title": exam.title,
                "created_at": utc(exam.created_at),
                "grade": exam.grade,
                "exam_stage": exam.exam_stage,
                "grading_mode": "individual" if individual else exam.grading_mode,
                "sections": [
                    {
                        "key": part["key"],
                        "time_limit_minutes": part["time_limit_minutes"],
                        "question_count": len(part["items"]),
                        "attempt_id": attempts[(exam.mock_exam_id, part["key"])].attempt_id
                        if (exam.mock_exam_id, part["key"]) in attempts
                        else None,
                        "finished": bool(attempts[(exam.mock_exam_id, part["key"])].finished_at)
                        if (exam.mock_exam_id, part["key"]) in attempts
                        else False,
                    }
                    for part in data["sections"]
                ],
            }
        )
    return {"items": result}


def start_attempt(
    db, user_id, exam_id, section_key, individual=False, retake=False, randomize=False
):
    exam = db.get(MockExam, exam_id)
    if exam is None or not exam.is_published:
        raise HTTPException(404, "公開中の模擬試験が見つかりません。")
    require_delivery_access(db, exam, user_id)
    is_individual = bool(
        individual
        or (
            exam.grading_mode == "individual" and getattr(exam, "source_mock_exam_id", None) is None
        )
    )
    purpose = "personal" if individual else "assigned"
    if randomize and not is_individual:
        raise HTTPException(422, "ランダム出題は個人学習でのみ利用できます。")
    if retake and not is_individual:
        raise HTTPException(422, "再受験は個人採点でのみ利用できます。")
    if getattr(exam, "source_mock_exam_id", None) is not None and individual:
        raise HTTPException(422, "お知らせの配信分は指定された学習モードで受験してください。")
    existing = db.scalar(
        select(MockExamAttempt).where(
            MockExamAttempt.user_id == user_id,
            MockExamAttempt.mock_exam_id == exam_id,
            MockExamAttempt.section_key == section_key,
            MockExamAttempt.purpose == purpose,
        )
    )
    if existing is None and is_individual and retake:
        existing = db.scalar(
            select(MockExamAttempt).where(
                MockExamAttempt.user_id == user_id,
                MockExamAttempt.mock_exam_id == exam_id,
                MockExamAttempt.section_key == section_key,
            )
        )
    part = next(
        (part for part in MockExamStore(db).public(exam)["sections"] if part["key"] == section_key),
        None,
    )
    if part is None or not part["items"] or any(item is None for item in part["items"]):
        raise HTTPException(422, "この部の問題設定は完了していません。管理者へ連絡してください。")

    rng = SystemRandom()

    # 既存attemptがあり、リテイクでもランダム化でもない場合は既存レコードを返す
    if existing and not randomize and not retake:
        return public_attempt(existing)

    units, versions, first_versions = [], {}, {}
    for slot_index, item in enumerate(part["items"]):
        if item.get("first_exam_question_id"):
            source = db.get(FirstExamQuestion, item["first_exam_question_id"])
            if randomize and source:
                candidates = list(
                    db.scalars(
                        select(FirstExamQuestion).where(
                            FirstExamQuestion.grade == int(exam.grade),
                            FirstExamQuestion.deleted_at.is_(None),
                            FirstExamQuestion.number == source.number,
                        )
                    )
                )
                if candidates:
                    source = rng.choice(candidates)
            if source is None or source.deleted_at is not None or source.grade != int(exam.grade):
                raise HTTPException(
                    409, "一次問題が変更・削除されています。管理者へ連絡してください。"
                )
            units.append(
                {
                    "kind": "question",
                    "slot_index": slot_index,
                    "first_exam_question_id": source.id,
                    "question": attempt_question(source),
                    "experience": None,
                }
            )
            first_versions[str(source.id)] = fingerprint(source)
        elif item["question_id"]:
            source = db.get(Question, item["question_id"])
            if randomize and source:
                from app.models import Blank

                candidates = list(
                    db.scalars(
                        select(Question).where(
                            Question.grade == int(exam.grade),
                            Question.deleted_at.is_(None),
                            Question.number == source.number,
                            exists().where(
                                Blank.question_id == Question.question_id,
                                Blank.archived.is_(False),
                            ),
                        )
                    )
                )
                if candidates:
                    source = rng.choice(candidates)
            if source is None or source.deleted_at is not None:
                raise HTTPException(409, "問題が変更・削除されています。管理者へ連絡してください。")
            records = DatabaseQuestionRepository(db).find_candidates(
                int(exam.grade), [], [], [source.question_id]
            )
            if not records:
                raise HTTPException(409, "問題を読み込めません。管理者へ連絡してください。")
            questions = expand_questions([_to_public_question(records[0], rng)])
            number = item.get("sub_question_number")
            if number is not None:
                questions = [
                    q
                    for q in questions
                    if any(blank.sub_question_number == number for blank in q.blanks)
                ]
            if not questions:
                raise HTTPException(409, "出題する小問がありません。管理者へ連絡してください。")
            versions[str(source.question_id)] = source.version
            for question in questions:
                units.append(
                    {
                        "kind": "question",
                        "slot_index": slot_index,
                        "question": question.model_dump(mode="json"),
                        "experience": None,
                    }
                )
        else:
            form = db.get(ExperienceFormat, item["experience_format_id"])
            if randomize:
                all_forms = list(
                    db.scalars(
                        select(ExperienceFormat).where(ExperienceFormat.deleted_at.is_(None))
                    )
                )
                if all_forms:
                    form = rng.choice(all_forms)
            if form is None:
                raise HTTPException(
                    409, "経験記述が変更・削除されています。管理者へ連絡してください。"
                )
            units.append(
                {
                    "kind": "experience",
                    "slot_index": slot_index,
                    "question": None,
                    "experience": {
                        "experience_format_id": form.experience_format_id,
                        "title": form.title,
                        "sections": sections_of(form),
                        "document": document_of(form),
                    },
                }
            )

    now = datetime.now(UTC)
    if existing and (randomize or retake):
        existing.answers = {}
        existing.started_at = now
        existing.expires_at = now + timedelta(minutes=part["time_limit_minutes"])
        existing.finished_at = None
        existing.version += 1
        existing.state = {
            "review_request_log_ids": existing.state.get("review_request_log_ids", []),
            "title": f"{exam.title}（ランダム出題）" if randomize else exam.title,
            "units": units,
            "versions": versions,
            "first_versions": first_versions,
            "grading_mode": "individual" if is_individual else exam.grading_mode,
            "is_random_template": bool(randomize),
        }
        commit(db)
        return public_attempt(existing)

    values = {
        "attempt_id": str(uuid4()),
        "mock_exam_id": exam_id,
        "user_id": user_id,
        "section_key": section_key,
        "purpose": purpose,
        "state": {
            "title": f"{exam.title}（ランダム出題）" if randomize else exam.title,
            "units": units,
            "versions": versions,
            "first_versions": first_versions,
            "grading_mode": "individual" if is_individual else exam.grading_mode,
            "is_random_template": bool(randomize),
        },
        "answers": {},
        "started_at": now,
        "expires_at": now + timedelta(minutes=part["time_limit_minutes"]),
        "version": 1,
    }

    db.execute(
        insert(MockExamAttempt)
        .values(**values)
        .on_conflict_do_nothing(
            index_elements=["mock_exam_id", "user_id", "section_key", "purpose"]
        )
    )
    commit(db)
    row = db.scalar(
        select(MockExamAttempt).where(
            MockExamAttempt.user_id == user_id,
            MockExamAttempt.mock_exam_id == exam_id,
            MockExamAttempt.section_key == section_key,
            MockExamAttempt.purpose == purpose,
        )
    )
    return public_attempt(row)


def validate_answers(row, answers):
    allowed = {str(i): unit for i, unit in enumerate(row.state["units"])}
    if not answers.keys() <= allowed.keys():
        raise HTTPException(422, "回答する問題番号が受験内容と一致しません。")
    for key, values in answers.items():
        unit = allowed[key]
        if unit["kind"] == "question":
            ids = {str(blank["blank_id"]) for blank in unit["question"]["blanks"]}
            if not values.keys() <= ids or (
                not unit.get("first_exam_question_id")
                and any(len(answer) > 255 for answer in values.values())
            ):
                raise HTTPException(422, "問題の回答欄と一致しないか、255文字を超えています。")
            if unit.get("first_exam_question_id") and any(
                answer and answer not in unit["question"]["blanks"][0]["choices"]
                for answer in values.values()
            ):
                raise HTTPException(422, "一次問題の選択肢から回答してください。")
        else:
            sections = unit["experience"]["sections"]
            if not values.keys() <= {str(i) for i in range(len(sections))}:
                raise HTTPException(422, "経験記述の回答欄が一致しません。")
            for field, answer in values.items():
                limit = sections[int(field)].get("max_chars") or 10000
                if len(answer) > limit:
                    raise HTTPException(422, f"経験記述の回答は{limit}文字以内にしてください。")


def finish_attempt(db, row):
    if row.finished_at:
        return
    # 受験中に管理者が問題を保存し直しても、終了は止めない。止めると、時間切れのあとも
    # 終了できず、相互採点の模試は受け直しもできないので、その受験記録が未終了のまま残る。
    # 採点できる問題は今の正答で採点する。受験中に削除された問題・なくなった空欄は採点せず、
    # 回答は受験記録（answers）に残す。
    # 終了と履歴保存は同じトランザクション。並行する終了要求はversionで一度だけ通す。
    row.version += 1
    row.finished_at = datetime.now(UTC)
    flush(db)
    individual = row.state.get("grading_mode") == "individual"
    review = []
    for index, unit in enumerate(row.state["units"]):
        values = row.answers.get(str(index), {})
        if unit.get("first_exam_question_id"):
            source = db.get(FirstExamQuestion, unit["first_exam_question_id"])
            if source is None or source.deleted_at is not None:
                continue
            answer = values.get(str(source.id), "")
            # 回答は「1．選択肢の文」の形。受験中に選択肢の文が直されても採点できるよう、
            # 開始時の並びから選択肢の番号にして渡す
            shown = unit["question"]["blanks"][0]["choices"]
            if answer in shown:
                answer = str(shown.index(answer) + 1)
            result = grade_answers(
                db,
                row.user_id,
                AnswerRequest(
                    question_id=source.id,
                    exam_type="first",
                    answers=[BlankAnswer(blank_id=source.id, answer=answer)],
                ),
                commit_result=False,
            )
            review.append(
                {
                    "unit_index": index,
                    "results": [entry.model_dump(mode="json") for entry in result.results],
                }
            )
        elif unit["kind"] == "question":
            q = unit["question"]
            try:
                # 問題が削除された・空欄がなくなったときは、書き込む前の確認で 404 / 400 になる
                result = grade_answers(
                    db,
                    row.user_id,
                    AnswerRequest(
                        question_id=q["question_id"],
                        mock_exam_id=None if individual else row.mock_exam_id,
                        submitted_only=True,
                        answers=[
                            BlankAnswer(
                                blank_id=blank["blank_id"],
                                answer=values.get(str(blank["blank_id"]), ""),
                            )
                            for blank in q["blanks"]
                        ],
                    ),
                    commit_result=False,
                    allow_mock_snapshot=True,
                    defer_self_assessment=individual,
                )
            except HTTPException:
                continue
            if individual:
                review.append(
                    {
                        "unit_index": index,
                        "results": [entry.model_dump(mode="json") for entry in result.results],
                    }
                )
        else:
            experience = unit["experience"]
            now = datetime.now(UTC)
            db.add(
                ExperienceAnswer(
                    user_id=row.user_id,
                    experience_format_id=experience["experience_format_id"],
                    mock_exam_id=None if individual else row.mock_exam_id,
                    content=json.dumps(
                        {
                            "answers": [
                                values.get(str(i), "") for i in range(len(experience["sections"]))
                            ]
                        },
                        ensure_ascii=False,
                    ),
                    created_at=now,
                    updated_at=now,
                )
            )
    if individual or row.state.get("first_versions"):
        row.state = {**row.state, "review": review}
    complete_mock_notices(db, row)


def complete_mock_notices(db, attempt):
    if attempt.purpose == "personal":
        return
    from sqlalchemy import or_

    from app.models import Announcement, AnnouncementCheck, AnnouncementMockExam, User
    from app.schemas.auth import CurrentUser
    from app.services.announcements import AnnouncementStore, visible_to

    user = db.get(User, attempt.user_id)
    if user is None or user.role != "learner":
        return
    now = datetime.now(UTC)
    current = CurrentUser(id=user.user_id, email=user.login_id, role=user.role)
    attempt_exam = db.get(MockExam, attempt.mock_exam_id)
    source_id = attempt_exam.source_mock_exam_id or attempt.mock_exam_id
    related = select(AnnouncementMockExam.announcement_id).where(
        AnnouncementMockExam.mock_exam_id == source_id
    )
    for notice in db.scalars(
        select(Announcement).where(
            or_(
                Announcement.mock_exam_id == source_id,
                Announcement.announcement_id.in_(related),
            )
        )
    ):
        if not visible_to(notice, current, now, is_studying=user.is_studying):
            continue
        ids = AnnouncementStore(db).mock_exam_ids(notice)
        ids = [
            scoped.mock_exam_id
            if (scoped := delivery_exam(db, notice.announcement_id, source_id))
            else source_id
            for source_id in ids
        ]
        completed = {
            (row.mock_exam_id, row.section_key): row
            for row in db.scalars(
                select(MockExamAttempt).where(
                    MockExamAttempt.user_id == user.user_id,
                    MockExamAttempt.mock_exam_id.in_(ids),
                    MockExamAttempt.purpose == "assigned",
                )
            )
            if row.finished_at
        }
        all_done = True
        for exam_id in ids:
            exam = db.get(MockExam, exam_id)
            for part in MockExamStore(db).public(exam)["sections"]:
                row = completed.get((exam_id, part["key"]))
                if row is None or utc(row.finished_at) < utc(notice.created_at):
                    all_done = False
        if ids and all_done:
            db.execute(
                insert(AnnouncementCheck)
                .values(
                    announcement_id=notice.announcement_id,
                    user_id=user.user_id,
                    checked_at=now,
                    check_method="auto",
                )
                .on_conflict_do_nothing()
            )


def update_attempt(db, user_id, attempt_id, payload, finish=False):
    row = get_attempt(db, user_id, attempt_id)
    if row.finished_at:
        if finish:
            return public_attempt(row)
        raise HTTPException(409, "この試験は終了しています。")
    if row.version != payload.version:
        raise HTTPException(409, "別の画面で回答が更新されました。再読み込みしてください。")
    if datetime.now(UTC) < utc(row.expires_at):
        validate_answers(row, payload.answers)
        row.answers = payload.answers
    # 時間切れの要求は、期限前に保存された回答のみで終了する。
    row.version += 1
    flush(db)
    if finish or datetime.now(UTC) >= utc(row.expires_at):
        finish_attempt(db, row)
    commit(db)
    return public_attempt(row)


def finish_expired_attempts(db):
    rows = db.scalars(
        select(MockExamAttempt).where(
            MockExamAttempt.finished_at.is_(None), MockExamAttempt.expires_at <= datetime.now(UTC)
        )
    ).all()
    for row in rows:
        # 変更された問題は無理に採点せず回答を残す。
        try:
            with db.begin_nested():
                finish_attempt(db, row)
        except HTTPException:
            continue
    if rows:
        commit(db)


def update_self_assessment(db, user_id, attempt_id, unit_index, blank_id, is_correct):
    row = get_attempt(db, user_id, attempt_id)
    if not row.finished_at:
        raise HTTPException(400, "試験が終了していません。")
    state = dict(row.state)
    if state.get("grading_mode") != "individual":
        raise HTTPException(400, "この試験は自己採点できません。")
    units = state.get("units", [])
    if 0 <= unit_index < len(units) and units[unit_index].get("first_exam_question_id"):
        raise HTTPException(400, "一次の選択問題は自動採点のため変更できません。")
    reviews = [dict(entry) for entry in state.get("review", [])]
    found = False
    for unit_entry in reviews:
        if unit_entry.get("unit_index") == unit_index:
            new_results = []
            for r in unit_entry.get("results", []):
                r_dict = dict(r)
                if r_dict.get("blank_id") == blank_id:
                    r_dict["is_correct"] = is_correct
                    found = True
                new_results.append(r_dict)
            unit_entry["results"] = new_results
    if not found:
        raise HTTPException(404, "対象の設問が見つかりません。")
    state["review"] = reviews
    row.version += 1
    row.state = state
    commit(db)
    return public_attempt(row)
