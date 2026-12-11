"""管理者が全解答を確認し、問題単位の任意フィードバックをまとめて送る。"""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from app.models import MockQuestionFeedback, PeerReview
from app.services.database import commit, utc
from app.services.mock_exam_results import learner_results
from app.services.peer_reviews import save_peer_review


def send_question_feedback(db, actor, exam_id, learner_id, payload):
    if actor is None or actor.role != "admin":
        raise HTTPException(403, "管理者だけが問題別フィードバックを送信できます。")
    data = learner_results(db, exam_id, learner_id)
    available = {
        (part["attempt_id"], unit["unit_index"]): unit
        for part in data["sections"]
        for unit in part["units"]
    }
    keys = [(entry.attempt_id, entry.unit_index) for entry in payload.items]
    if len(keys) != len(set(keys)):
        raise HTTPException(422, "同じ問題を複数回指定しています。")
    now = datetime.now(UTC)
    for key in keys:
        unit = available.get(key)
        if unit is not None:
            timestamps = [item["reviewed_at"] for item in unit["grading_items"]]
            if unit["feedback"]:
                timestamps.append(unit["feedback"]["reviewed_at"])
            now = max(
                [now] + [utc(value) + timedelta(microseconds=1) for value in timestamps if value]
            )
    count = 0
    delivery_id = str(uuid4())
    unchanged_rows = []
    try:
        for entry in payload.items:
            unit = available.get((entry.attempt_id, entry.unit_index))
            if unit is None:
                raise HTTPException(404, "提出済みの問題が見つかりません。")
            expected = {
                (item["answer_log_id"], item["experience_answer_id"]): item
                for item in unit["grading_items"]
            }
            supplied = {
                (grade.answer_log_id, grade.experience_answer_id): grade for grade in entry.grades
            }
            if len(supplied) != len(entry.grades) or set(expected) != set(supplied):
                raise HTTPException(422, "この問題の記述判定をすべて指定してください。")
            if any(grade.mock_exam_id != exam_id for grade in entry.grades):
                raise HTTPException(422, "別の模試の判定を含めることはできません。")
            existing = db.scalar(
                select(MockQuestionFeedback).where(
                    MockQuestionFeedback.attempt_id == entry.attempt_id,
                    MockQuestionFeedback.unit_index == entry.unit_index,
                )
            )
            comment = entry.comment or None
            unchanged = (
                existing is not None
                and existing.comment == comment
                and all(
                    grade.is_correct == expected[key]["is_correct"]
                    for key, grade in supplied.items()
                )
            )
            if unchanged:
                unchanged_rows.append((existing, entry.expected_reviewed_at))
                continue
            if (utc(existing.reviewed_at) if existing else None) != (
                utc(entry.expected_reviewed_at) if entry.expected_reviewed_at else None
            ):
                raise HTTPException(
                    409,
                    "ほかの人が問題のフィードバックを更新しました。入力は保持して最新の結果を確認してください。",
                )
            if existing:
                changed = db.execute(
                    update(MockQuestionFeedback)
                    .where(
                        MockQuestionFeedback.feedback_id == existing.feedback_id,
                        MockQuestionFeedback.reviewed_at == existing.reviewed_at,
                    )
                    .values(comment=comment, reviewed_at=now, feedback_seen_at=None)
                    .execution_options(synchronize_session=False)
                )
                if changed.rowcount != 1:
                    raise HTTPException(409, "フィードバックの同時更新を検知しました。")
                db.refresh(existing)
            else:
                existing = MockQuestionFeedback(
                    attempt_id=entry.attempt_id,
                    unit_index=entry.unit_index,
                    reviewer_user_id=actor.user_id,
                    comment=comment,
                    content={},
                    reviewed_at=now,
                )
                db.add(existing)
                try:
                    db.flush()
                except IntegrityError:
                    raise HTTPException(
                        409, "ほかの人が先にフィードバックを送信しました。"
                    ) from None
            answers = [dict(answer) for answer in unit["answers"]]
            review_map = {}
            for key, grade in supplied.items():
                # 旧採点との競合検知も同じトランザクションで行う。
                grade.check_version = True
                grade.comment = expected[key].get("comment")
                result = save_peer_review(
                    db,
                    actor,
                    grade,
                    commit_result=False,
                    sync_question=False,
                    allow_admin_self=True,
                    reviewed_at=now,
                )
                review = db.get(PeerReview, result["peer_review_id"])
                review.question_feedback_id = existing.feedback_id
                labels = [
                    index
                    for index, answer in enumerate(answers)
                    if key[1] is not None
                    or (
                        answer.get("answer_log_id") == key[0]
                        if "answer_log_id" in answer
                        else answer["label"] == expected[key]["label"]
                    )
                ]
                for index in labels:
                    answers[index]["is_correct"] = grade.is_correct
                review_map[str(review.peer_review_id)] = labels
            existing.content = {
                "batch_id": delivery_id,
                "title": unit["title"],
                "answers": answers,
                "model_answer": unit["model_answer"],
                "review_map": review_map,
            }
            existing.reviewer_user_id = actor.user_id
            count += 1
        # 一部だけ変更した再送も、送信した全問題を同じまとまりにする。
        if count:
            for row, expected_time in unchanged_rows:
                if utc(row.reviewed_at) != (utc(expected_time) if expected_time else None):
                    raise HTTPException(409, "フィードバックの同時更新を検知しました。")
                changed = db.execute(
                    update(MockQuestionFeedback)
                    .where(
                        MockQuestionFeedback.feedback_id == row.feedback_id,
                        MockQuestionFeedback.reviewed_at == row.reviewed_at,
                    )
                    .values(
                        content={**row.content, "batch_id": delivery_id},
                        reviewed_at=now,
                        feedback_seen_at=None,
                    )
                    .execution_options(synchronize_session=False)
                )
                if changed.rowcount != 1:
                    raise HTTPException(409, "フィードバックの同時更新を検知しました。")
        commit(db)
    except Exception:
        db.rollback()
        raise
    return {"sent_count": len(payload.items), "updated_count": count}


def sync_legacy_feedback(db, review):
    if review.question_feedback_id is None:
        return
    feedback = db.get(MockQuestionFeedback, review.question_feedback_id)
    if feedback is None:
        return
    content = dict(feedback.content)
    answers = [dict(answer) for answer in content.get("answers", [])]
    for index in content.get("review_map", {}).get(str(review.peer_review_id), []):
        answers[index]["is_correct"] = review.is_correct
        answers[index]["comment"] = review.comment
    content["answers"] = answers
    changed = db.execute(
        update(MockQuestionFeedback)
        .where(
            MockQuestionFeedback.feedback_id == feedback.feedback_id,
            MockQuestionFeedback.reviewed_at == feedback.reviewed_at,
        )
        .values(
            content=content,
            comment=feedback.comment,
            reviewed_at=review.reviewed_at,
            feedback_seen_at=None,
        )
        .execution_options(synchronize_session=False)
    )
    if changed.rowcount != 1:
        raise HTTPException(409, "問題のフィードバックが同時更新されています。")
    db.refresh(feedback)
