"""管理者専用の受験状況・提出済み結果。現在の学習中の学習者で人数を数える。"""

from fastapi import HTTPException
from sqlalchemy import func, or_, select

from app.models import (
    AnswerLog,
    Blank,
    ExperienceAnswer,
    MockExam,
    MockExamAttempt,
    MockExamReviewer,
    MockExamSection,
    MockQuestionFeedback,
    PeerReview,
    User,
)
from app.services.database import utc
from app.services.mock_exam_attempts import compute_score_summary, finish_expired_attempts


def section_keys(db, exam_id):
    return sorted(
        db.scalars(
            select(MockExamSection.section_key).where(MockExamSection.mock_exam_id == exam_id)
        ),
        key=lambda key: {"main": 0, "morning": 1, "afternoon": 2}[key],
    ) or ["main"]


def participation(db, exam_ids):
    studying = set(
        db.scalars(
            select(User.user_id).where(
                User.role == "learner", User.is_studying.is_(True), User.deleted_at.is_(None)
            )
        )
    )
    parts = {}
    for exam_id, key in db.execute(
        select(MockExamSection.mock_exam_id, MockExamSection.section_key).where(
            MockExamSection.mock_exam_id.in_(exam_ids)
        )
    ):
        parts.setdefault(exam_id, set()).add(key)
    completed = {}
    started = {}
    for exam_id, user_id, key, finished, purpose in db.execute(
        select(
            MockExamAttempt.mock_exam_id,
            MockExamAttempt.user_id,
            MockExamAttempt.section_key,
            MockExamAttempt.finished_at,
            MockExamAttempt.purpose,
        ).where(MockExamAttempt.mock_exam_id.in_(exam_ids), MockExamAttempt.user_id.in_(studying))
    ):
        started.setdefault(exam_id, set()).add(user_id)
        if finished:
            completed.setdefault((exam_id, user_id, purpose), set()).add(key)
    return {
        exam_id: {
            "studying_count": len(studying),
            "completed_count": sum(
                any(
                    parts.get(exam_id, {"main"}).issubset(
                        completed.get((exam_id, user_id, purpose), set())
                    )
                    for purpose in ("assigned", "personal")
                )
                for user_id in studying
            ),
            "started_count": len(started.get(exam_id, set())),
        }
        for exam_id in exam_ids
    }


def _summarize_attempt_units(units, review, exam_id, user_id, log_verdicts, exp_verdicts):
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
                verdict = review_by_blank.get(bid)
                if verdict is None:
                    verdict = log_verdicts.get((exam_id, user_id, bid))
                if verdict is True:
                    correct_items += 1
                    graded_items += 1
                elif verdict is False:
                    graded_items += 1
        elif unit.get("first_exam_question_id"):
            qid = unit.get("first_exam_question_id")
            total_items += 1
            verdict = review_by_blank.get(qid)
            if verdict is True:
                correct_items += 1
                graded_items += 1
            elif verdict is False:
                graded_items += 1
        elif unit.get("kind") == "experience" and unit.get("experience"):
            fid = unit["experience"].get("experience_format_id")
            total_items += 1
            verdict = exp_verdicts.get((exam_id, user_id, fid))
            if verdict is True:
                correct_items += 1
                graded_items += 1
            elif verdict is False:
                graded_items += 1
    return total_items, correct_items, graded_items


def home_participation(db):
    finish_expired_attempts(db)
    exams = list(db.scalars(select(MockExam).where(MockExam.is_published.is_(True))))
    ids = [exam.mock_exam_id for exam in exams]
    counts = participation(db, ids)
    if not ids:
        return {"items": []}
    users = {
        u.user_id: u
        for u in db.scalars(select(User).where(User.deleted_at.is_(None)).order_by(User.user_id))
    }
    studying_ids = [u.user_id for u in users.values() if u.role == "learner" and u.is_studying]
    assigned_map = {
        (row.mock_exam_id, row.examinee_user_id): row.reviewer_user_id
        for row in db.scalars(
            select(MockExamReviewer).where(MockExamReviewer.mock_exam_id.in_(ids))
        )
    }
    parts = {}
    for exam_id, key in db.execute(
        select(MockExamSection.mock_exam_id, MockExamSection.section_key).where(
            MockExamSection.mock_exam_id.in_(ids)
        )
    ):
        parts.setdefault(exam_id, set()).add(key)
    attempts = list(
        db.scalars(select(MockExamAttempt).where(MockExamAttempt.mock_exam_id.in_(ids)))
    )
    log_verdicts = {}
    for log, review in db.execute(
        select(AnswerLog, PeerReview)
        .outerjoin(PeerReview, PeerReview.answer_log_id == AnswerLog.answer_log_id)
        .where(AnswerLog.mock_exam_id.in_(ids))
        .order_by(AnswerLog.answer_log_id)
    ):
        verdict = review.is_correct if review is not None else log.is_correct
        log_verdicts[(log.mock_exam_id, log.user_id, log.blank_id)] = verdict
    exp_verdicts = {}
    for ans, review in db.execute(
        select(ExperienceAnswer, PeerReview)
        .outerjoin(
            PeerReview,
            PeerReview.experience_answer_id == ExperienceAnswer.experience_answer_id,
        )
        .where(ExperienceAnswer.mock_exam_id.in_(ids))
        .order_by(ExperienceAnswer.experience_answer_id)
    ):
        if review is not None:
            exp_verdicts[(ans.mock_exam_id, ans.user_id, ans.experience_format_id)] = (
                review.is_correct
            )

    attempts_by_exam_user = {}
    for att in attempts:
        attempts_by_exam_user.setdefault((att.mock_exam_id, att.user_id), []).append(att)

    items = []
    for exam in exams:
        eid = exam.mock_exam_id
        pair_uids = sorted(
            set(studying_ids)
            | {uid for (m_id, uid) in assigned_map if m_id == eid and uid in users}
        )
        pairs = []
        for uid in pair_uids:
            u = users.get(uid)
            if not u:
                continue
            rev_id = assigned_map.get((eid, uid)) or exam.reviewer_user_id
            rev = users.get(rev_id) if rev_id else None
            pairs.append(
                {
                    "examinee_user_id": uid,
                    "examinee_name": u.name,
                    "reviewer_user_id": rev.user_id if rev else None,
                    "reviewer_name": rev.name if rev else None,
                }
            )
        required_keys = parts.get(eid, {"main"})
        learner_scores = []
        for uid in studying_ids:
            u = users[uid]
            user_atts = attempts_by_exam_user.get((eid, uid), [])
            chosen_atts = []
            for purpose in ("assigned", "personal"):
                p_atts = [a for a in user_atts if a.purpose == purpose and a.finished_at]
                if required_keys.issubset({a.section_key for a in p_atts}):
                    chosen_atts = p_atts
                    break
            if not chosen_atts:
                chosen_atts = [a for a in user_atts if a.finished_at]
            status = (
                "completed"
                if required_keys.issubset({a.section_key for a in chosen_atts})
                else "in_progress"
                if user_atts
                else "not_started"
            )
            total_i = 0
            correct_i = 0
            graded_i = 0
            for att in chosen_atts:
                t_c, c_c, g_c = _summarize_attempt_units(
                    att.state.get("units", []),
                    att.state.get("review", []),
                    eid,
                    uid,
                    log_verdicts,
                    exp_verdicts,
                )
                total_i += t_c
                correct_i += c_c
                graded_i += g_c
            learner_scores.append(
                {
                    "user_id": uid,
                    "name": u.name,
                    "status": status,
                    "correct_items": correct_i if chosen_atts else None,
                    "graded_items": graded_i if chosen_atts else None,
                    "total_items": total_i if chosen_atts else None,
                    "accuracy_rate": round(correct_i * 100 / graded_i) if graded_i > 0 else None,
                }
            )
        items.append(
            {
                "mock_exam_id": eid,
                **counts[eid],
                "pairs": pairs,
                "learner_scores": learner_scores,
            }
        )
    return {"items": items}


def require_exam(db, exam_id):
    exam = db.get(MockExam, exam_id)
    if exam is None:
        raise HTTPException(404, "模擬試験が見つかりません。")
    return exam


def exam_results(db, exam_id, page):
    exam = require_exam(db, exam_id)
    finish_expired_attempts(db)
    keys = section_keys(db, exam_id)
    has_attempt = (
        select(MockExamAttempt.attempt_id)
        .where(MockExamAttempt.mock_exam_id == exam_id, MockExamAttempt.user_id == User.user_id)
        .exists()
    )
    query = select(User).where(User.deleted_at.is_(None), or_(User.role == "learner", has_attempt))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    users = db.scalars(
        query.order_by(User.is_studying.desc(), User.name, User.user_id)
        .offset((page - 1) * 20)
        .limit(20)
    ).all()
    user_ids = [user.user_id for user in users]
    attempts = {
        (row.user_id, row.section_key, row.purpose): row
        for row in db.scalars(
            select(MockExamAttempt).where(
                MockExamAttempt.mock_exam_id == exam_id,
                MockExamAttempt.user_id.in_(user_ids),
            )
        )
    }
    log_verdicts_by_user: dict[int, dict[int, bool | None]] = {}
    exp_verdicts_by_user: dict[int, dict[int, bool | None]] = {}
    if user_ids:
        for log, review in db.execute(
            select(AnswerLog, PeerReview)
            .outerjoin(PeerReview, PeerReview.answer_log_id == AnswerLog.answer_log_id)
            .where(AnswerLog.mock_exam_id == exam_id, AnswerLog.user_id.in_(user_ids))
            .order_by(AnswerLog.answer_log_id)
        ):
            log_verdicts_by_user.setdefault(log.user_id, {})[log.blank_id] = (
                review.is_correct if review is not None else log.is_correct
            )
        for ans, review in db.execute(
            select(ExperienceAnswer, PeerReview)
            .outerjoin(
                PeerReview,
                PeerReview.experience_answer_id == ExperienceAnswer.experience_answer_id,
            )
            .where(ExperienceAnswer.mock_exam_id == exam_id, ExperienceAnswer.user_id.in_(user_ids))
            .order_by(ExperienceAnswer.experience_answer_id)
        ):
            exp_verdicts_by_user.setdefault(ans.user_id, {})[ans.experience_format_id] = (
                review.is_correct if review is not None else None
            )
    return {
        "title": exam.title,
        "mock_exam_id": exam_id,
        **participation(db, [exam_id])[exam_id],
        "total": total,
        "items": [
            {
                "user_id": user.user_id,
                "name": user.name,
                "is_studying": user.role == "learner" and user.is_studying,
                "sections": [
                    {
                        "key": key,
                        "purpose": purpose,
                        "status": "not_started"
                        if (user.user_id, key, purpose) not in attempts
                        else "completed"
                        if attempts[(user.user_id, key, purpose)].finished_at
                        else "in_progress",
                        "score_summary": compute_score_summary(
                            attempts[(user.user_id, key, purpose)].state.get("units", []),
                            attempts[(user.user_id, key, purpose)].state.get("review", []),
                            log_verdicts=(
                                log_verdicts_by_user.get(user.user_id, {})
                                if purpose == "assigned"
                                and attempts[(user.user_id, key, purpose)].state.get("grading_mode")
                                != "individual"
                                else None
                            ),
                            exp_verdicts=(
                                exp_verdicts_by_user.get(user.user_id, {})
                                if purpose == "assigned"
                                and attempts[(user.user_id, key, purpose)].state.get("grading_mode")
                                != "individual"
                                else None
                            ),
                        )
                        if (
                            (user.user_id, key, purpose) in attempts
                            and attempts[(user.user_id, key, purpose)].finished_at
                        )
                        else None,
                    }
                    for purpose in ("assigned", "personal")
                    if purpose == "assigned"
                    or any(uid == user.user_id and p == purpose for uid, _, p in attempts)
                    for key in keys
                ],
            }
            for user in users
        ],
    }


def learner_results(db, exam_id, user_id):
    exam = require_exam(db, exam_id)
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise HTTPException(404, "ユーザが見つかりません。")
    finish_expired_attempts(db)
    attempts = db.scalars(
        select(MockExamAttempt)
        .where(MockExamAttempt.mock_exam_id == exam_id, MockExamAttempt.user_id == user_id)
        .order_by(MockExamAttempt.started_at, MockExamAttempt.attempt_id)
    ).all()
    # 途中の保存回答は結果として公開しない。提出後の回答は受験時のスナップショットを使う。
    finished = [row for row in attempts if row.finished_at]
    logs = {}
    for log, review in db.execute(
        select(AnswerLog, PeerReview)
        .outerjoin(PeerReview, PeerReview.answer_log_id == AnswerLog.answer_log_id)
        .where(AnswerLog.mock_exam_id == exam_id, AnswerLog.user_id == user_id)
        .order_by(AnswerLog.answer_log_id)
    ):
        logs[log.blank_id] = (log, review)
    experiences = {}
    for answer, review in db.execute(
        select(ExperienceAnswer, PeerReview)
        .outerjoin(
            PeerReview, PeerReview.experience_answer_id == ExperienceAnswer.experience_answer_id
        )
        .where(ExperienceAnswer.mock_exam_id == exam_id, ExperienceAnswer.user_id == user_id)
        .order_by(ExperienceAnswer.experience_answer_id)
    ):
        experiences[answer.experience_format_id] = (answer, review)
    feedbacks = {
        (entry.attempt_id, entry.unit_index): entry
        for entry in db.scalars(
            select(MockQuestionFeedback)
            .join(MockExamAttempt)
            .where(MockExamAttempt.mock_exam_id == exam_id, MockExamAttempt.user_id == user_id)
        )
    }
    # 正答は空欄ごとに db.get(Blank) で引くので、先にまとめて読んで持っておく（SQL を空欄の数だけ出さない）
    blank_ids = {
        blank["blank_id"]
        for row in finished
        for unit in row.state["units"]
        if unit["kind"] == "question" and not unit.get("first_exam_question_id")
        for blank in unit["question"]["blanks"]
    }
    _preloaded_blanks = (
        list(db.scalars(select(Blank).where(Blank.blank_id.in_(blank_ids)))) if blank_ids else []
    )
    sections = []
    for row in finished:
        units = []
        individual = row.state.get("grading_mode") == "individual"
        review_by_unit = {
            entry["unit_index"]: entry["results"] for entry in row.state.get("review", [])
        }
        for index, unit in enumerate(row.state["units"]):
            values = row.answers.get(str(index), {})
            grading = []
            references = []
            if unit["kind"] == "question":
                question = unit["question"]
                own_results = {entry["blank_id"]: entry for entry in review_by_unit.get(index, [])}
                answers = []
                for blank in question["blanks"]:
                    pair = logs.get(blank["blank_id"])
                    log, review = pair if pair else (None, None)
                    correct = (
                        own_results.get(blank["blank_id"], {}).get("is_correct")
                        if individual or unit.get("first_exam_question_id")
                        else log.is_correct
                        if log
                        else None
                    )
                    answers.append(
                        {
                            "label": blank["label"],
                            "answer_log_id": log.answer_log_id
                            if log and not individual and not unit.get("first_exam_question_id")
                            else None,
                            "answer": values.get(str(blank["blank_id"]), ""),
                            "is_correct": correct,
                            "comment": review.comment if review and not individual else None,
                        }
                    )
                    if (
                        not individual
                        and not unit.get("first_exam_question_id")
                        and log
                        and (log.is_correct is None or review)
                    ):
                        grading.append(
                            {
                                "kind": "short_answer",
                                "answer_log_id": log.answer_log_id,
                                "experience_answer_id": None,
                                "label": blank["label"],
                                "is_correct": review.is_correct if review else None,
                                "reviewed_at": utc(review.reviewed_at) if review else None,
                                "comment": review.comment if review else None,
                            }
                        )
                    source_blank = (
                        db.get(Blank, blank["blank_id"])
                        if not unit.get("first_exam_question_id")
                        else None
                    )
                    reference = own_results.get(blank["blank_id"], {}).get("correct_answer") or (
                        source_blank.correct_answer if source_blank else ""
                    )
                    if reference:
                        references.append(f"解答{blank['label']}：{reference}")
                item = {
                    "title": f"問題{question.get('number') or index + 1}",
                    "text": question["text"],
                    "sub_questions": question.get("sub_questions", []),
                    "images": question.get("images", []),
                    "answers": answers,
                }
            else:
                form = unit["experience"]
                pair = experiences.get(form["experience_format_id"])
                answer, review = pair if pair else (None, None)
                correct = review.is_correct if review and not individual else None
                if not individual and answer:
                    grading.append(
                        {
                            "kind": "experience",
                            "answer_log_id": None,
                            "experience_answer_id": answer.experience_answer_id,
                            "label": "経験記述",
                            "is_correct": correct,
                            "reviewed_at": utc(review.reviewed_at) if review else None,
                            "comment": review.comment if review else None,
                        }
                    )
                item = {
                    "title": form["title"],
                    "text": "\n\n".join(
                        value for value in (form.get("document") or {}).values() if value
                    ),
                    "sub_questions": [],
                    "images": [],
                    "answers": [
                        {
                            "label": section["label"],
                            "answer": values.get(str(i), ""),
                            "is_correct": correct,
                            "comment": review.comment if review and not individual else None,
                        }
                        for i, section in enumerate(form["sections"])
                    ],
                }
                references = [
                    f"{section['label']}：{section.get('hint', '')}" for section in form["sections"]
                ]
            item.update(
                {
                    "unit_index": unit.get("slot_index", index),
                    "grading_items": grading,
                    "model_answer": "\n".join(references),
                }
            )
            units.append(item)
        grouped = {}
        for unit in units:
            key = unit["unit_index"]
            if key not in grouped:
                grouped[key] = unit
            else:
                target = grouped[key]
                for field in ("sub_questions", "images", "answers", "grading_items"):
                    for value in unit[field]:
                        if value not in target[field]:
                            target[field].append(value)
                if unit["model_answer"] and unit["model_answer"] != target["model_answer"]:
                    target["model_answer"] += "\n" + unit["model_answer"]
        for key, unit in grouped.items():
            feedback = feedbacks.get((row.attempt_id, key))
            unit["feedback"] = (
                {
                    "feedback_id": feedback.feedback_id,
                    "comment": feedback.comment,
                    "reviewed_at": utc(feedback.reviewed_at),
                }
                if feedback
                else None
            )
        units = list(grouped.values())
        peer_log_verdicts = (
            {
                bid: review.is_correct if review is not None else log.is_correct
                for bid, (log, review) in logs.items()
            }
            if row.purpose == "assigned" and not individual
            else None
        )
        peer_exp_verdicts = (
            {
                fid: review.is_correct if review is not None else None
                for fid, (_, review) in experiences.items()
            }
            if row.purpose == "assigned" and not individual
            else None
        )
        sections.append(
            {
                "key": row.section_key,
                "attempt_id": row.attempt_id,
                "purpose": row.purpose,
                "started_at": utc(row.started_at),
                "finished_at": utc(row.finished_at),
                "grading_mode": row.state.get("grading_mode", "peer"),
                "score_summary": compute_score_summary(
                    row.state.get("units", []),
                    row.state.get("review", []),
                    log_verdicts=peer_log_verdicts,
                    exp_verdicts=peer_exp_verdicts,
                )
                if row.finished_at
                else None,
                "units": units,
            }
        )
    return {
        "user_id": user_id,
        "name": user.name,
        "mock_exam_title": exam.title,
        "attempt_statuses": [
            {
                "key": key,
                "purpose": purpose,
                "status": "not_started"
                if not any(row.section_key == key and row.purpose == purpose for row in attempts)
                else "completed"
                if any(
                    row.section_key == key and row.purpose == purpose and row.finished_at
                    for row in attempts
                )
                else "in_progress",
            }
            for purpose in ("assigned", "personal")
            for key in section_keys(db, exam_id)
        ],
        "sections": sections,
    }
