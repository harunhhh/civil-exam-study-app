"""回答者本人だけが受け取る採点フィードバックと確認状態。"""

from sqlalchemy import or_, select

from app.models import (
    AnswerLog,
    Blank,
    ExperienceAnswer,
    ExperienceFormat,
    Explanation,
    KeyPoint,
    MockExam,
    MockExamAttempt,
    MockQuestionFeedback,
    PeerReview,
    Question,
    QuestionImage,
    SubQuestion,
)
from app.services.database import utc
from app.services.experience import answers_of, document_of, sections_of
from app.services.experience_questions import public_metadata


def owned_reviews(user_id):
    return (
        select(PeerReview)
        .outerjoin(AnswerLog, PeerReview.answer_log_id == AnswerLog.answer_log_id)
        .outerjoin(
            ExperienceAnswer,
            PeerReview.experience_answer_id == ExperienceAnswer.experience_answer_id,
        )
        .where(
            or_(AnswerLog.user_id == user_id, ExperienceAnswer.user_id == user_id),
            PeerReview.question_feedback_id.is_(None),
        )
    )


def unread_condition():
    return or_(
        PeerReview.feedback_seen_at.is_(None), PeerReview.feedback_seen_at < PeerReview.reviewed_at
    )


def owned_question_reviews(user_id):
    return (
        select(MockQuestionFeedback).join(MockExamAttempt).where(MockExamAttempt.user_id == user_id)
    )


def question_unread():
    return or_(
        MockQuestionFeedback.feedback_seen_at.is_(None),
        MockQuestionFeedback.feedback_seen_at < MockQuestionFeedback.reviewed_at,
    )


def experience_prompt(document, sections):
    instructions = [
        value for value in (document or {}).values() if isinstance(value, str) and value.strip()
    ]
    if instructions:
        return "\n\n".join(instructions)
    return "\n".join(
        f"{section['label']}：{section['hint']}" if section.get("hint") else section["label"]
        for section in sections
    )


def public_feedback(db, review, explanations, key_points, images_by_question):
    exam = db.get(MockExam, review.mock_exam_id) if review.mock_exam_id else None
    explanation = None
    points = []
    if review.answer_log_id:
        log = db.get(AnswerLog, review.answer_log_id)
        blank = db.get(Blank, log.blank_id)
        question = db.get(Question, blank.question_id)
        texts = [question.text]
        sub = db.get(SubQuestion, blank.sub_question_id) if blank.sub_question_id else None
        if sub and sub.text:
            texts.append(f"小問{sub.number}：{sub.text}")
        question_text = "\n\n".join(filter(None, texts))
        image_scopes = {0, sub.number} if sub else {0}
        question_images = [
            {
                "label": image.label,
                "url": f"/api/questions/{question.question_id}/images/{image.question_image_id}",
            }
            for image in images_by_question.get(question.question_id, [])
            if image.sub_question_number in image_scopes
        ]
        title = f"{question.grade}級 {question.year}年 問題{question.number} 解答{blank.label}"
        answer = log.answer
        model = blank.correct_answer
        explanation = explanations.get(blank.blank_id)
        points = key_points.get(blank.blank_id, [])
        answered_at = log.answered_at
    else:
        record = db.get(ExperienceAnswer, review.experience_answer_id)
        form = db.get(ExperienceFormat, record.experience_format_id)
        title = f"経験記述：{form.title}"
        sections = sections_of(form)
        question_text = experience_prompt(document_of(form), sections)
        question_images = public_metadata(record).get("problem_images") or []
        values = answers_of(record)
        answer = [
            {
                "label": section["label"],
                "hint": section.get("hint", ""),
                "answer": values[index] if index < len(values) else "",
            }
            for index, section in enumerate(sections)
        ]
        model = "設問の指示・ヒントと採点コメントを確認してください。"
        answered_at = record.created_at
    return {
        "peer_review_id": review.peer_review_id,
        "feedback_kind": "peer",
        "feedback_id": review.peer_review_id,
        "mock_exam_id": review.mock_exam_id,
        "mock_exam_title": exam.title if exam else "模擬問題",
        "question_title": title,
        "question_text": question_text,
        "question_images": question_images,
        "learner_answer": answer,
        "model_answer": model,
        "explanation": explanation,
        "key_points": points,
        "is_correct": review.is_correct,
        "comment": review.comment,
        # どの時点の解答への採点かを示す（解き直した最新の解答とは違うことがある）
        "answered_at": utc(answered_at) if answered_at else None,
        "reviewed_at": utc(review.reviewed_at),
        "seen_at": utc(review.feedback_seen_at) if review.feedback_seen_at else None,
        "unread": review.feedback_seen_at is None
        or utc(review.feedback_seen_at) < utc(review.reviewed_at),
    }


def question_feedback_units(attempt, review):
    return [
        unit
        for index, unit in enumerate(attempt.state.get("units", []))
        if unit.get("slot_index", index) == review.unit_index
    ]


def question_feedback_blanks(units):
    for unit in units:
        if unit["kind"] == "question" and not unit.get("first_exam_question_id"):
            yield from unit["question"]["blanks"]


def question_feedback_prompt(units):
    texts = []
    for unit in units:
        if unit["kind"] == "question":
            question = unit["question"]
            texts.append(question["text"])
            texts.extend(
                f"小問{sub['number']}：{sub['text']}"
                for sub in question.get("sub_questions", [])
                if sub["text"]
            )
        else:
            form = unit["experience"]
            texts.append(experience_prompt(form.get("document"), form["sections"]))
    return "\n\n".join(dict.fromkeys(filter(None, texts)))


def public_question_feedback(db, review, explanations, key_points):
    attempt = db.get(MockExamAttempt, review.attempt_id)
    exam = db.get(MockExam, attempt.mock_exam_id)
    answers = review.content.get("answers", [])
    correctness = [answer["is_correct"] for answer in answers]
    correct = (
        None if not correctness or any(value is None for value in correctness) else all(correctness)
    )
    units = question_feedback_units(attempt, review)
    images_by_url = {}
    for unit in units:
        for image in (unit.get("question") or {}).get("images") or []:
            images_by_url.setdefault(image["url"], image)
    blanks = {blank["blank_id"]: blank["label"] for blank in question_feedback_blanks(units)}
    explanation = "\n\n".join(
        f"解答{label}：{explanations[blank_id]}"
        for blank_id, label in blanks.items()
        if explanations.get(blank_id)
    )
    return {
        "peer_review_id": None,
        "feedback_kind": "question",
        "feedback_id": review.feedback_id,
        "mock_exam_id": attempt.mock_exam_id,
        "mock_exam_title": exam.title,
        "question_title": review.content["title"],
        "question_text": question_feedback_prompt(units),
        "question_images": list(images_by_url.values()),
        "learner_answer": [
            {
                "label": f"{answer['label']}（{'未判定' if answer['is_correct'] is None else '正解' if answer['is_correct'] else '不正解'}）",
                "hint": answer.get("comment") or "",
                "answer": answer["answer"],
            }
            for answer in answers
        ],
        "model_answer": review.content.get("model_answer"),
        "explanation": explanation or None,
        "key_points": [
            f"解答{label}：{point}"
            for blank_id, label in blanks.items()
            for point in key_points.get(blank_id, [])
        ],
        "is_correct": correct,
        "comment": review.comment,
        # 模擬試験を提出した日時（この時点の解答を採点した）
        "answered_at": utc(attempt.finished_at) if attempt.finished_at else None,
        "reviewed_at": utc(review.reviewed_at),
        "seen_at": utc(review.feedback_seen_at) if review.feedback_seen_at else None,
        "unread": review.feedback_seen_at is None
        or utc(review.feedback_seen_at) < utc(review.reviewed_at),
    }


def _preload_feedback(db, review_ids, feedback_ids):
    """フィードバックの一覧で使う行を種類ごとに IN で読み、返したリストで持っておく。

    セッションは読んだ行を弱い参照で持つので、持っておかないと db.get がまた SELECT を出す。
    """

    def load(model, key, ids):
        ids = {i for i in ids if i is not None}
        return list(db.scalars(select(model).where(key.in_(ids)))) if ids else []

    reviews = load(PeerReview, PeerReview.peer_review_id, review_ids)
    feedbacks = load(MockQuestionFeedback, MockQuestionFeedback.feedback_id, feedback_ids)
    attempts = load(MockExamAttempt, MockExamAttempt.attempt_id, [f.attempt_id for f in feedbacks])
    exams = load(
        MockExam,
        MockExam.mock_exam_id,
        [r.mock_exam_id for r in reviews] + [a.mock_exam_id for a in attempts],
    )
    logs = load(AnswerLog, AnswerLog.answer_log_id, [r.answer_log_id for r in reviews])
    blanks = load(Blank, Blank.blank_id, [log.blank_id for log in logs])
    questions = load(Question, Question.question_id, [b.question_id for b in blanks])
    sub_questions = load(
        SubQuestion, SubQuestion.sub_question_id, [b.sub_question_id for b in blanks]
    )
    records = load(
        ExperienceAnswer,
        ExperienceAnswer.experience_answer_id,
        [r.experience_answer_id for r in reviews],
    )
    forms = load(
        ExperienceFormat,
        ExperienceFormat.experience_format_id,
        [r.experience_format_id for r in records],
    )
    return (
        reviews
        + feedbacks
        + attempts
        + exams
        + logs
        + blanks
        + questions
        + sub_questions
        + records
        + forms
    )


def feedback_items(db, keys):
    keys = list(keys)
    _preloaded = _preload_feedback(
        db,
        [key for kind, key in keys if kind == "peer"],
        [key for kind, key in keys if kind == "question"],
    )
    blank_ids = {row.blank_id for row in _preloaded if isinstance(row, AnswerLog)}
    for row in _preloaded:
        if isinstance(row, MockQuestionFeedback):
            attempt = db.get(MockExamAttempt, row.attempt_id)
            units = question_feedback_units(attempt, row)
            blank_ids.update(blank["blank_id"] for blank in question_feedback_blanks(units))
    explanations = {}
    key_points = {}
    images_by_question = {}
    question_ids = {row.question_id for row in _preloaded if isinstance(row, Question)}
    if question_ids:
        for image in db.scalars(
            select(QuestionImage)
            .where(QuestionImage.question_id.in_(question_ids))
            .order_by(QuestionImage.question_image_id)
        ):
            images_by_question.setdefault(image.question_id, []).append(image)
    if blank_ids:
        for row in db.scalars(
            select(Explanation)
            .where(Explanation.blank_id.in_(blank_ids))
            .order_by(Explanation.updated_at.desc(), Explanation.explanation_id.desc())
        ):
            explanations.setdefault(row.blank_id, row.body.strip())
        for row in db.scalars(
            select(KeyPoint)
            .where(KeyPoint.blank_id.in_(blank_ids))
            .order_by(KeyPoint.blank_id, KeyPoint.display_order)
        ):
            if row.text.strip():
                key_points.setdefault(row.blank_id, []).append(row.text)
    return [
        public_feedback(db, db.get(PeerReview, key), explanations, key_points, images_by_question)
        if kind == "peer"
        else public_question_feedback(
            db, db.get(MockQuestionFeedback, key), explanations, key_points
        )
        for kind, key in keys
    ]
