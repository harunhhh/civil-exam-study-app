"""履歴の保存済み判定を集計する。論理削除済みは集計しない。"""

from datetime import UTC, datetime, time, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import case, func, literal, select, union_all
from sqlalchemy.orm import Session

from app.models import AnswerLog, Blank, ExamDate, Field, PeerReview, Question, Subfield, User
from app.models.first_exam import FirstExamAnswerLog, FirstExamQuestion
from app.services.database import UNCLASSIFIED_FIELD, utc

# 日本は夏時間がないため固定の+9時間で扱い、Windowsのtzdataに依存しない。
JST = timezone(timedelta(hours=9))


def answer_statement(user_id: int | None = None):
    statement = (
        select(AnswerLog)
        .join(User)
        .join(Blank, AnswerLog.blank_id == Blank.blank_id)
        .join(Question)
        .where(User.deleted_at.is_(None), Question.deleted_at.is_(None))
    )
    if user_id is not None:
        statement = statement.where(AnswerLog.user_id == user_id)
    return statement


def first_exam_answer_statement(user_id: int | None = None):
    statement = (
        select(FirstExamAnswerLog)
        .join(User, FirstExamAnswerLog.user_id == User.user_id)
        .join(FirstExamQuestion, FirstExamAnswerLog.question_id == FirstExamQuestion.id)
        .where(User.deleted_at.is_(None))
    )
    if user_id is not None:
        statement = statement.where(FirstExamAnswerLog.user_id == user_id)
    return statement


def judged_statement():
    """正誤が決まった解答だけ。模擬試験の記述問題で採点待ち（is_correct が空）のものは、
    不正解に数えないよう集計から外す（F34）。判定が付くと数に入る。"""
    return answer_statement().where(AnswerLog.is_correct.is_not(None))


def learner(db: Session, user_id: int):
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None or user.role != "learner":
        raise HTTPException(404, "学習者が見つかりません。")
    return user


def learning_progress(db: Session, user_id: int, exam_type: str = "second"):
    return learning_progresses(db, [user_id], exam_type=exam_type)[user_id]


def learning_progresses(db: Session, user_ids: list[int], exam_type: str = "second"):
    """一覧ページに必要な利用者だけを、分野ごとにまとめて集計する。"""
    if not user_ids:
        return {}
    by_user = {uid: [] for uid in user_ids}
    if exam_type in ("first", "all"):
        counts_first = db.execute(
            select(
                FirstExamAnswerLog.user_id,
                FirstExamQuestion.field_id,
                func.count(FirstExamAnswerLog.id),
                func.sum(case((FirstExamAnswerLog.is_correct.is_(True), 1), else_=0)),
                func.count(func.distinct(FirstExamQuestion.id)),
                func.max(FirstExamAnswerLog.answered_at),
            )
            .select_from(FirstExamAnswerLog)
            .join(User, FirstExamAnswerLog.user_id == User.user_id)
            .join(FirstExamQuestion, FirstExamAnswerLog.question_id == FirstExamQuestion.id)
            .where(User.deleted_at.is_(None), FirstExamAnswerLog.user_id.in_(user_ids))
            .group_by(FirstExamAnswerLog.user_id, FirstExamQuestion.field_id)
        ).all()
        for row in counts_first:
            by_user[row[0]].append(row[1:])
    if exam_type in ("second", "all"):
        source = judged_statement().where(AnswerLog.user_id.in_(user_ids)).subquery()
        counts_second = db.execute(
            select(
                source.c.user_id,
                Question.field_id,
                func.count(source.c.answer_log_id),
                func.sum(case((source.c.is_correct.is_(True), 1), else_=0)),
                func.count(func.distinct(Question.question_id)),
                func.max(source.c.answered_at),
            )
            .select_from(source)
            .join(Blank, source.c.blank_id == Blank.blank_id)
            .join(Question)
            .group_by(source.c.user_id, Question.field_id)
        ).all()
        for row in counts_second:
            by_user[row[0]].append(row[1:])
    fields = db.scalars(select(Field).order_by(Field.display_order, Field.field_id)).all()
    return {uid: _progress_from_counts(by_user[uid], fields) for uid in user_ids}


def _progress_from_counts(counts, all_fields):
    """集計済みの値から、本人画面と管理一覧に共通の表示形式を組み立てる。"""
    by_field = {}
    for row in counts:
        fid = row[0]
        if fid in by_field:
            prev = by_field[fid]
            by_field[fid] = (
                fid,
                int(prev[1]) + int(row[1]),
                int(prev[2]) + int(row[2]),
                int(prev[3]) + int(row[3]),
                max(prev[4], row[4]) if prev[4] and row[4] else (prev[4] or row[4]),
            )
        else:
            by_field[fid] = row
    fields = []
    for field in all_fields:
        row = by_field.get(field.field_id)
        answered, correct, question_count = (
            (int(row[1]), int(row[2]), int(row[3])) if row else (0, 0, 0)
        )
        fields.append(
            {
                "field_id": field.field_id,
                "field": field.name,
                "answered_count": answered,
                "correct_count": correct,
                "question_count": question_count,
                "accuracy": round(100 * correct / answered, 2) if answered else 0,
            }
        )
    # 大分類が空の問題に答えた分は、最後に「未分類」の行として出す（合計にも入れる）
    unclassified = by_field.get(None)
    if unclassified:
        answered, correct = int(unclassified[1]), int(unclassified[2])
        fields.append(
            {
                "field_id": None,
                "field": UNCLASSIFIED_FIELD,
                "answered_count": answered,
                "correct_count": correct,
                "question_count": int(unclassified[3]),
                "accuracy": round(100 * correct / answered, 2) if answered else 0,
            }
        )
    answered = sum(field["answered_count"] for field in fields)
    correct = sum(field["correct_count"] for field in fields)
    last = max((utc(row[4]) for row in counts), default=None)
    return {
        "fields": fields,
        "answered_count": answered,
        "correct_count": correct,
        "question_count": sum(field["question_count"] for field in fields),
        "accuracy": round(100 * correct / answered, 2) if answered else 0,
        "last_answered_at": last,
    }


def _add_history_problem_context(db: Session, items: list[dict], exam_type: str):
    """履歴ページにある問題だけを一括取得する。正答・解説は追加しない。"""
    if not items:
        return
    from app.models import QuestionImage, SubQuestion
    from app.services.first_exam_mock_sources import (
        choices_of,
        public_choice_images,
        public_images,
    )

    ids = {item["question_id"] for item in items}
    if exam_type == "first":
        questions = {
            q.id: q
            for q in db.scalars(select(FirstExamQuestion).where(FirstExamQuestion.id.in_(ids)))
        }
        for item in items:
            q = questions[item["question_id"]]
            item.update(
                question_text=q.text,
                question_images=public_images(q),
                question_choices=choices_of(q),
                question_choice_images=public_choice_images(q),
            )
        return
    texts = dict(
        db.execute(
            select(Question.question_id, Question.text).where(Question.question_id.in_(ids))
        ).all()
    )
    subquestions = {
        blank_id: (number, text)
        for blank_id, number, text in db.execute(
            select(Blank.blank_id, SubQuestion.number, SubQuestion.text)
            .outerjoin(SubQuestion, Blank.sub_question_id == SubQuestion.sub_question_id)
            .where(Blank.blank_id.in_({item["blank_id"] for item in items}))
        )
    }
    images = {}
    for image in db.scalars(
        select(QuestionImage)
        .where(QuestionImage.question_id.in_(ids))
        .order_by(QuestionImage.question_image_id)
    ):
        images.setdefault(image.question_id, []).append(image)
    for item in items:
        number, text = subquestions[item["blank_id"]]
        item.update(
            question_text=texts[item["question_id"]],
            sub_question_number=number,
            sub_question_text=text,
            question_images=[
                {
                    "label": image.label,
                    "url": f"/api/questions/{image.question_id}/images/{image.question_image_id}",
                }
                for image in images.get(item["question_id"], [])
                if image.sub_question_number in (0, number)
            ],
        )


def learner_answers(
    db: Session,
    user_id: int,
    page: int,
    per_page: int,
    *,
    own: bool = False,
    written_only: bool = False,
    exam_type: str = "second",
    _answer_log_ids: list[int] | None = None,
):
    user = db.get(User, user_id) if own else learner(db, user_id)
    if exam_type == "all":
        return _combined_answer_history(db, user, page, per_page, own, written_only)
    if exam_type == "first":
        source = first_exam_answer_statement(user_id)
        if _answer_log_ids is not None:
            source = source.where(FirstExamAnswerLog.id.in_(_answer_log_ids))
        total = db.scalar(select(func.count()).select_from(source.subquery()))
        statement = (
            source.add_columns(
                FirstExamQuestion.id,
                FirstExamQuestion.grade,
                FirstExamQuestion.year,
                FirstExamQuestion.period,
                FirstExamQuestion.number,
                FirstExamQuestion.choice_1,
                FirstExamQuestion.choice_2,
                FirstExamQuestion.choice_3,
                FirstExamQuestion.choice_4,
                FirstExamQuestion.correct_choice,
                func.coalesce(Field.name, UNCLASSIFIED_FIELD),
                Subfield.name,
            )
            .select_from(FirstExamAnswerLog)
            .outerjoin(Field, FirstExamQuestion.field_id == Field.field_id)
            .outerjoin(Subfield, FirstExamQuestion.subfield_id == Subfield.subfield_id)
            .order_by(FirstExamAnswerLog.answered_at.desc(), FirstExamAnswerLog.id.desc())
            .offset((page - 1) * per_page)
            .limit(per_page)
        )
        rows = db.execute(statement).all()
        items = []
        for (
            log,
            qid,
            grade,
            year,
            period,
            number,
            c1,
            c2,
            c3,
            c4,
            correct_choice,
            field,
            subfield,
        ) in rows:
            choices = [c1, c2, c3, c4]
            selected_idx = log.selected_choice - 1
            correct_idx = correct_choice - 1
            chosen_text = (
                f"({log.selected_choice}) {choices[selected_idx]}"
                if 0 <= selected_idx < 4
                else f"({log.selected_choice})"
            )
            correct_text = (
                f"({correct_choice}) {choices[correct_idx]}"
                if 0 <= correct_idx < 4
                else f"({correct_choice})"
            )
            items.append(
                {
                    "answer_log_id": log.id,
                    "blank_id": qid,
                    "label": f"{period}・四肢択一" if period else "四肢択一",
                    "question_id": qid,
                    "grade": grade,
                    "year": year,
                    "period": period,
                    "number": number,
                    "field": field,
                    "subfield": subfield,
                    "answer": chosen_text,
                    **({} if own else {"correct_answer": correct_text}),
                    "is_correct": log.is_correct,
                    "review_type": "auto",
                    "peer_comment": None,
                    "answered_at": utc(log.answered_at),
                }
            )
        _add_history_problem_context(db, items, "first")
        return {
            "user_id": user_id,
            "name": user.name,
            "progress": learning_progress(db, user_id, exam_type="first"),
            "items": items,
            "total": total,
            "page": page,
            "per_page": per_page,
        }

    source = answer_statement(user_id)
    if _answer_log_ids is not None:
        source = source.where(AnswerLog.answer_log_id.in_(_answer_log_ids))
    if written_only:
        # 管理者が書いた答えを確認するのは記述問題だけ（F24）。件数・ページもこの範囲で数える
        source = source.where(Question.question_type == "short_answer")
    total = db.scalar(select(func.count()).select_from(source.subquery()))
    statement = (
        source.add_columns(
            Blank.label,
            Blank.correct_answer,
            Question.question_id,
            Question.grade,
            Question.year,
            Question.number,
            Question.question_type,
            func.coalesce(Field.name, UNCLASSIFIED_FIELD),
            PeerReview.peer_review_id,
            PeerReview.comment,
            PeerReview.reviewed_at,
            Subfield.name,
        )
        .select_from(AnswerLog)
        .outerjoin(Field, Question.field_id == Field.field_id)
        .outerjoin(Subfield, Question.subfield_id == Subfield.subfield_id)
        .outerjoin(PeerReview, PeerReview.answer_log_id == AnswerLog.answer_log_id)
        .order_by(AnswerLog.answered_at.desc(), AnswerLog.answer_log_id.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    rows = db.execute(statement).all()
    from app.services.personal_review_requests import request_timestamps

    requested_at_map = request_timestamps(db, [row[0].answer_log_id for row in rows])
    items = []
    for (
        log,
        label,
        correct_answer,
        qid,
        grade,
        year,
        number,
        qtype,
        field,
        pr_id,
        pr_comment,
        pr_reviewed_at,
        subfield,
    ) in rows:
        review_type = None
        if qtype == "short_answer":
            if pr_id is not None:
                review_type = "peer"
            elif log.is_correct is None:
                review_type = "pending"
            else:
                review_type = "self"
        items.append(
            {
                "answer_log_id": log.answer_log_id,
                "blank_id": log.blank_id,
                "label": label,
                "question_id": qid,
                "grade": grade,
                "year": year,
                "number": number,
                "field": field,
                "subfield": subfield,
                "answer": log.answer,
                # 管理者が書いた答えと見比べられるよう、今の正答も返す（F24）。本人の履歴には出さない
                **({} if own else {"correct_answer": correct_answer}),
                "is_correct": log.is_correct,
                "review_type": review_type,
                "peer_comment": pr_comment if pr_id is not None else None,
                "reviewed_at": utc(pr_reviewed_at) if pr_reviewed_at is not None else None,
                "review_requested_at": requested_at_map.get(log.answer_log_id),
                "answered_at": utc(log.answered_at),
            }
        )
    _add_history_problem_context(db, items, "second")
    return {
        "user_id": user_id,
        "name": user.name,
        "progress": learning_progress(db, user_id),
        "items": items,
        "total": total,
        "page": page,
        "per_page": per_page,
    }


def _combined_answer_history(db, user, page, per_page, own, written_only):
    first = first_exam_answer_statement(user.user_id).with_only_columns(
        FirstExamAnswerLog.id.label("id"),
        FirstExamAnswerLog.answered_at.label("answered_at"),
        literal("first").label("exam_type"),
    )
    second = answer_statement(user.user_id).with_only_columns(
        AnswerLog.answer_log_id.label("id"),
        AnswerLog.answered_at.label("answered_at"),
        literal("second").label("exam_type"),
    )
    if written_only:
        first = first.where(False)
        second = second.where(Question.question_type == "short_answer")
    combined = union_all(first, second).subquery()
    total = db.scalar(select(func.count()).select_from(combined))
    refs = db.execute(
        select(combined.c.exam_type, combined.c.id)
        .order_by(combined.c.answered_at.desc(), combined.c.exam_type, combined.c.id.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    ).all()
    items = {}
    for stage in ("first", "second"):
        ids = [row.id for row in refs if row.exam_type == stage]
        if not ids:
            continue
        detail = learner_answers(
            db,
            user.user_id,
            1,
            per_page,
            own=own,
            written_only=written_only,
            exam_type=stage,
            _answer_log_ids=ids,
        )
        for item in detail["items"]:
            items[(stage, item["answer_log_id"])] = {**item, "exam_type": stage}
    return {
        "user_id": user.user_id,
        "name": user.name,
        "progress": learning_progress(db, user.user_id, exam_type="all"),
        "items": [
            items[(row.exam_type, row.id)] for row in refs if (row.exam_type, row.id) in items
        ],
        "total": total,
        "page": page,
        "per_page": per_page,
    }


def grade_records(db: Session, exam_type: str = "second"):
    today = datetime.now(JST).date()
    start = datetime.combine(today - timedelta(days=13), time(), tzinfo=JST)
    end = datetime.combine(today + timedelta(days=1), time(), tzinfo=JST)
    field_name = func.coalesce(Field.name, UNCLASSIFIED_FIELD)
    merged: dict[tuple, list[int]] = {}
    if exam_type in ("first", "all"):
        source = (
            first_exam_answer_statement()
            .where(
                FirstExamAnswerLog.answered_at >= start.astimezone(UTC),
                FirstExamAnswerLog.answered_at < end.astimezone(UTC),
            )
            .subquery()
        )
        day = func.date(source.c.answered_at, "+9 hours")
        rows_first = db.execute(
            select(
                source.c.user_id,
                FirstExamQuestion.grade,
                FirstExamQuestion.year,
                FirstExamQuestion.period,
                field_name,
                Subfield.name,
                day,
                func.count(source.c.id),
                func.sum(case((source.c.is_correct.is_(True), 1), else_=0)),
            )
            .select_from(source)
            .join(FirstExamQuestion, source.c.question_id == FirstExamQuestion.id)
            .outerjoin(Field, FirstExamQuestion.field_id == Field.field_id)
            .outerjoin(Subfield, FirstExamQuestion.subfield_id == Subfield.subfield_id)
            .group_by(
                source.c.user_id,
                FirstExamQuestion.grade,
                FirstExamQuestion.year,
                FirstExamQuestion.period,
                field_name,
                Subfield.name,
                day,
            )
        ).all()
        for uid, grade, year, period, field, subfield, d, answered, correct in rows_first:
            key = (uid, grade, year, period or None, field, subfield, d)
            if key not in merged:
                merged[key] = [0, 0]
            merged[key][0] += int(answered)
            merged[key][1] += int(correct)
    if exam_type in ("second", "all"):
        source = (
            judged_statement()
            .where(
                AnswerLog.answered_at >= start.astimezone(UTC),
                AnswerLog.answered_at < end.astimezone(UTC),
            )
            .subquery()
        )
        day = func.date(source.c.answered_at, "+9 hours")
        rows_second = db.execute(
            select(
                source.c.user_id,
                Question.grade,
                Question.year,
                field_name,
                Subfield.name,
                day,
                func.count(source.c.answer_log_id),
                func.sum(case((source.c.is_correct.is_(True), 1), else_=0)),
            )
            .select_from(source)
            .join(Blank, source.c.blank_id == Blank.blank_id)
            .join(Question)
            .outerjoin(Field, Question.field_id == Field.field_id)
            .outerjoin(Subfield, Question.subfield_id == Subfield.subfield_id)
            .group_by(
                source.c.user_id, Question.grade, Question.year, field_name, Subfield.name, day
            )
        ).all()
        for uid, grade, year, field, subfield, d, answered, correct in rows_second:
            # 2次には区分がない
            key = (uid, grade, year, None, field, subfield, d)
            if key not in merged:
                merged[key] = [0, 0]
            merged[key][0] += int(answered)
            merged[key][1] += int(correct)
    rows = [
        (uid, grade, year, period, field, subfield, d, ans, cor)
        for (uid, grade, year, period, field, subfield, d), (ans, cor) in sorted(
            merged.items(),
            key=lambda x: (
                x[0][6],
                x[0][0],
                x[0][1],
                x[0][2],
                x[0][3] or "",
                x[0][4],
                x[0][5] or "",
            ),
        )
    ]

    users = db.scalars(select(User).where(User.deleted_at.is_(None)).order_by(User.user_id))
    return {
        "today": today.isoformat(),
        "users": [
            {
                "user_id": user.user_id,
                "name": user.name,
                "email": user.login_id,
                "role": user.role,
                "target_grade": user.target_grade,
                "is_studying": user.is_studying,
            }
            for user in users
        ],
        "records": [
            {
                "user_id": uid,
                "grade": grade,
                "year": year,
                "period": period,
                "field": field,
                "subfield": subfield,
                "date": date,
                "answered": int(answered),
                "correct": int(correct),
            }
            for uid, grade, year, period, field, subfield, date, answered, correct in rows
        ],
    }


def exam_period_start(exam: ExamDate, exams: list[ExamDate]):
    """1つの試験日の成績を数え始める日。同じ級の前の試験日（境目の日は新しい方に数える）。

    級が空（共通）の試験日は、どの級の試験日とも同じ級として扱う。前がなければ最初から数える。
    """
    earlier = [
        other.exam_date
        for other in exams
        if other.exam_date < exam.exam_date
        and (exam.grade is None or other.grade is None or other.grade == exam.grade)
    ]
    return max(earlier, default=None)


def exam_date_grades(db: Session, exam_type: str = "second"):
    """試験日ごとの成績 (F23)。前の試験日からその試験日の前日までの解答を、ユーザごとに数える。"""
    exams = list(db.scalars(select(ExamDate).order_by(ExamDate.exam_date, ExamDate.exam_date_id)))
    records = []
    periods = []
    for exam in exams:
        start = exam_period_start(exam, exams)
        periods.append(start)
        by_uid: dict[int, list[int]] = {}
        if exam_type in ("first", "all"):
            statement = first_exam_answer_statement().where(
                FirstExamAnswerLog.answered_at
                < datetime.combine(exam.exam_date, time(), tzinfo=JST).astimezone(UTC)
            )
            if start is not None:
                statement = statement.where(
                    FirstExamAnswerLog.answered_at
                    >= datetime.combine(start, time(), tzinfo=JST).astimezone(UTC)
                )
            if exam.grade in ("1", "2"):
                statement = statement.where(FirstExamQuestion.grade == int(exam.grade))
            source = statement.subquery()
            rows_first = db.execute(
                select(
                    source.c.user_id,
                    func.count(source.c.id),
                    func.sum(case((source.c.is_correct.is_(True), 1), else_=0)),
                )
                .group_by(source.c.user_id)
                .order_by(source.c.user_id)
            ).all()
            for uid, answered, correct in rows_first:
                if uid not in by_uid:
                    by_uid[uid] = [0, 0, 0]
                by_uid[uid][0] += int(answered)
                by_uid[uid][1] += int(correct)
        if exam_type in ("second", "all"):
            statement = answer_statement().where(
                AnswerLog.answered_at
                < datetime.combine(exam.exam_date, time(), tzinfo=JST).astimezone(UTC)
            )
            if start is not None:
                statement = statement.where(
                    AnswerLog.answered_at
                    >= datetime.combine(start, time(), tzinfo=JST).astimezone(UTC)
                )
            if exam.grade in ("1", "2"):
                statement = statement.where(Question.grade == int(exam.grade))
            source = statement.subquery()
            rows_second = db.execute(
                select(
                    source.c.user_id,
                    func.count(source.c.answer_log_id),
                    func.sum(case((source.c.is_correct.is_(True), 1), else_=0)),
                    func.sum(case((source.c.is_correct.is_(None), 1), else_=0)),
                )
                .group_by(source.c.user_id)
                .order_by(source.c.user_id)
            ).all()
            for uid, answered, correct, pending in rows_second:
                if uid not in by_uid:
                    by_uid[uid] = [0, 0, 0]
                by_uid[uid][0] += int(answered)
                by_uid[uid][1] += int(correct)
                by_uid[uid][2] += int(pending)
        rows = [(uid, vals[0], vals[1], vals[2]) for uid, vals in sorted(by_uid.items())]
        records += [
            {
                "exam_date_id": exam.exam_date_id,
                "user_id": uid,
                "answered": int(answered),
                "correct": int(correct),
                # 模擬試験の記述問題で、採点者がまだ判定していないもの (F34)
                "pending": int(pending),
            }
            for uid, answered, correct, pending in rows
        ]
    return {
        "exam_dates": [
            {
                "exam_date_id": exam.exam_date_id,
                "name": exam.name,
                "exam_date": exam.exam_date.isoformat(),
                "grade": exam.grade,
                "period_start": start.isoformat() if start else None,
                "period_end": (exam.exam_date - timedelta(days=1)).isoformat(),
            }
            for exam, start in zip(exams, periods, strict=True)
        ],
        "records": records,
    }


def save_learner_written_feedback(
    db: Session,
    admin_user_id: int,
    target_user_id: int,
    payload,
) -> dict:
    """管理者が成績確認で選択した個人の記述・経験記述にフィードバックを保存する（R23）。"""
    from sqlalchemy import update
    from sqlalchemy.exc import IntegrityError

    from app.models import ExperienceAnswer
    from app.services.database import commit

    target_user = learner(db, target_user_id)
    if payload.answer_log_id is None and payload.experience_answer_id is None:
        raise HTTPException(422, "短文記述または経験記述の解答IDを指定してください。")
    if payload.answer_log_id is not None and payload.experience_answer_id is not None:
        raise HTTPException(422, "短文記述と経験記述は同時に指定できません。")

    now = datetime.now(UTC)

    if payload.answer_log_id is not None:
        log = db.get(AnswerLog, payload.answer_log_id)
        if not log or log.user_id != target_user.user_id:
            raise HTTPException(404, "指定した学習者の短文記述解答が見つかりません。")
        blank = db.get(Blank, log.blank_id)
        question = db.get(Question, blank.question_id) if blank else None
        if not question or question.question_type != "short_answer":
            raise HTTPException(400, "短文記述以外の解答にはフィードバックを入力できません。")
        review = db.scalar(select(PeerReview).where(PeerReview.answer_log_id == log.answer_log_id))
        mock_exam_id = log.mock_exam_id
        ids = {"answer_log_id": log.answer_log_id, "experience_answer_id": None}
        log.is_correct = payload.is_correct
    else:
        exp_ans = db.get(ExperienceAnswer, payload.experience_answer_id)
        if not exp_ans or exp_ans.user_id != target_user.user_id:
            raise HTTPException(404, "指定した学習者の経験記述解答が見つかりません。")
        review = db.scalar(
            select(PeerReview).where(
                PeerReview.experience_answer_id == exp_ans.experience_answer_id
            )
        )
        mock_exam_id = exp_ans.mock_exam_id
        ids = {"answer_log_id": None, "experience_answer_id": exp_ans.experience_answer_id}

    if review is not None and review.reviewed_at and now <= utc(review.reviewed_at):
        now = utc(review.reviewed_at) + timedelta(microseconds=1)

    if review is None:
        review = PeerReview(
            **ids,
            mock_exam_id=mock_exam_id,
            reviewer_user_id=admin_user_id,
            is_correct=payload.is_correct,
            comment=payload.comment,
            reviewed_at=now,
        )
        db.add(review)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                409, "ほかの管理者が先に採点しました。最新の結果を確認してください。"
            ) from None
    else:
        if payload.expected_reviewed_at is not None and utc(review.reviewed_at) != utc(
            payload.expected_reviewed_at
        ):
            raise HTTPException(
                409, "ほかの管理者が先に採点結果を更新しました。最新の結果を確認してください。"
            )
        db.execute(
            update(PeerReview)
            .where(PeerReview.peer_review_id == review.peer_review_id)
            .values(
                is_correct=payload.is_correct,
                comment=payload.comment,
                reviewed_at=now,
                reviewer_user_id=admin_user_id,
                feedback_seen_at=None,
            )
            .execution_options(synchronize_session=False)
        )
        db.refresh(review)

    if review.question_feedback_id is not None:
        from app.services.mock_question_feedback import sync_legacy_feedback

        sync_legacy_feedback(db, review)

    commit(db)
    return {
        "peer_review_id": review.peer_review_id,
        "is_correct": review.is_correct,
        "comment": review.comment,
        "reviewed_at": utc(review.reviewed_at),
    }
