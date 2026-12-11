"""学習期間（17）。学習中にした日から外した日までを残し、期間で成績を集計する。

- 学習中にしたら期間を始め、外したら終える（学習者・管理者のどちらが操作しても同じ）。
- 期間は「どの試験のための学習か」と結ぶ。本人が選んだ試験日のうち、これからで一番近いもの。
- 期間の行は上書きし、変更の前と後を study_period_changes に残す。
- 全体の集計は、指定した期間に一度でも学習中だった人の、その期間のすべての解答を数える。
"""

from datetime import UTC, date, datetime, time, timedelta

from fastapi import HTTPException
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models import (
    AnswerLog,
    ExamDate,
    FirstExamAnswerLog,
    StudyPeriod,
    StudyPeriodChange,
    User,
    UserExamDate,
)
from app.services.database import check_version, commit, utc
from app.services.progress import JST, answer_statement, first_exam_answer_statement


def jst_day_start(day: date) -> datetime:
    if day == date.min:
        raise HTTPException(422, "日付は0001年1月2日以降を指定してください。")
    return datetime.combine(day, time(), tzinfo=JST).astimezone(UTC)


def jst_day_end(day: date) -> datetime:
    """終了日の翌日0時をUTCへ変換し、日付上限は入力エラーにする。"""
    if day == date.max:
        raise HTTPException(422, "終了日は9999年12月30日以前を指定してください。")
    return jst_day_start(day + timedelta(days=1))


def open_period(db: Session, user_id: int) -> StudyPeriod | None:
    return db.scalar(
        select(StudyPeriod)
        .where(StudyPeriod.user_id == user_id, StudyPeriod.ended_at.is_(None))
        .order_by(StudyPeriod.started_at.desc())
    )


def target_exam(db: Session, user_id: int, now: datetime) -> ExamDate | None:
    """本人が選んだ試験日のうち、今日以降で一番近いもの。"""
    today = now.astimezone(JST).date()
    return db.scalar(
        select(ExamDate)
        .join(UserExamDate, UserExamDate.exam_date_id == ExamDate.exam_date_id)
        .where(UserExamDate.user_id == user_id, ExamDate.exam_date >= today)
        .order_by(ExamDate.exam_date, ExamDate.exam_date_id)
    )


def log_change(db, period, by, now, field, old, new):
    db.add(
        StudyPeriodChange(
            period_id=period.period_id,
            changed_by=by,
            changed_at=now,
            field=field,
            old_value=None if old is None else str(old),
            new_value=None if new is None else str(new),
        )
    )


def exam_label(period: StudyPeriod) -> str | None:
    if period.exam_name is None:
        return None
    return (
        f"{period.exam_name}（{period.exam_day.isoformat()}）"
        if period.exam_day
        else period.exam_name
    )


def set_exam(db, period, exam: ExamDate | None, by, now):
    if (exam.exam_date_id if exam else None) == period.exam_date_id:
        return
    before = exam_label(period)
    period.exam_date_id = exam.exam_date_id if exam else None
    period.exam_name = exam.name if exam else None
    period.exam_day = exam.exam_date if exam else None
    log_change(db, period, by, now, "exam", before, exam_label(period))


def sync_study_period(db: Session, user: User, by: int | None, now: datetime | None = None):
    """学習中の印に合わせて期間を始める・終える。呼んだ側で commit する。"""
    now = now or datetime.now(UTC)
    current = open_period(db, user.user_id)
    studying = user.role == "learner" and bool(user.is_studying) and user.deleted_at is None
    if studying and current is None:
        period = StudyPeriod(user_id=user.user_id, started_at=now, version=1)
        db.add(period)
        db.flush()
        log_change(db, period, by, now, "start", None, now.isoformat())
        set_exam(db, period, target_exam(db, user.user_id, now), by, now)
    elif studying and current is not None and current.exam_date_id is None:
        # 学習中のまま試験を選んだら、続いている期間に結ぶ
        set_exam(db, current, target_exam(db, user.user_id, now), by, now)
    elif not studying and current is not None:
        # 同じ瞬間に始めて終えたときも、終わりが始まりより後になるようにする
        current.ended_at = max(now, utc(current.started_at) + timedelta(microseconds=1))
        current.version += 1
        log_change(db, current, by, now, "end", None, utc(current.ended_at).isoformat())


def answer_counts(db: Session, user_ids: list[int] | None, start: datetime, end: datetime | None):
    """[start, end) のすべての解答を、ユーザごとに数える（1次・2次の両方）。"""
    result: dict[int, dict[str, int]] = {}

    def add(rows):
        for uid, answered, correct, pending in rows:
            row = result.setdefault(uid, {"answered": 0, "correct": 0, "pending": 0})
            row["answered"] += int(answered or 0)
            row["correct"] += int(correct or 0)
            row["pending"] += int(pending or 0)

    second = answer_statement().where(AnswerLog.answered_at >= start)
    first = first_exam_answer_statement().where(FirstExamAnswerLog.answered_at >= start)
    if end is not None:
        second = second.where(AnswerLog.answered_at < end)
        first = first.where(FirstExamAnswerLog.answered_at < end)
    if user_ids is not None:
        second = second.where(AnswerLog.user_id.in_(user_ids))
        first = first.where(FirstExamAnswerLog.user_id.in_(user_ids))
    for statement, key in ((second, "answer_log_id"), (first, "id")):
        source = statement.subquery()
        add(
            db.execute(
                select(
                    source.c.user_id,
                    func.count(source.c[key]),
                    func.sum(case((source.c.is_correct.is_(True), 1), else_=0)),
                    func.sum(case((source.c.is_correct.is_(None), 1), else_=0)),
                ).group_by(source.c.user_id)
            ).all()
        )
    return result


def public_period(period: StudyPeriod, counts: dict[str, int] | None = None):
    counts = counts or {"answered": 0, "correct": 0, "pending": 0}
    judged = counts["answered"] - counts["pending"]
    return {
        "period_id": period.period_id,
        "user_id": period.user_id,
        "exam_date_id": period.exam_date_id,
        "exam_name": period.exam_name,
        "exam_day": period.exam_day.isoformat() if period.exam_day else None,
        "started_at": utc(period.started_at),
        "ended_at": utc(period.ended_at) if period.ended_at else None,
        "version": period.version,
        **counts,
        "accuracy_rate": round(counts["correct"] / judged * 100) if judged else None,
    }


def list_periods(db: Session, user_id: int):
    """本人（または管理者が選んだ学習者）の、学習期間ごとの成績。新しい期間が先。"""
    periods = list(
        db.scalars(
            select(StudyPeriod)
            .where(StudyPeriod.user_id == user_id)
            .order_by(StudyPeriod.started_at.desc(), StudyPeriod.period_id.desc())
        )
    )
    items = []
    for period in periods:
        counts = answer_counts(
            db, [user_id], utc(period.started_at), utc(period.ended_at) if period.ended_at else None
        )
        items.append(public_period(period, counts.get(user_id)))
    return {"items": items}


def period_changes(db: Session, period_id: int):
    rows = db.execute(
        select(StudyPeriodChange, User.name)
        .outerjoin(User, User.user_id == StudyPeriodChange.changed_by)
        .where(StudyPeriodChange.period_id == period_id)
        .order_by(StudyPeriodChange.changed_at, StudyPeriodChange.change_id)
    ).all()
    return {
        "items": [
            {
                "changed_at": utc(change.changed_at),
                "changed_by_name": name,
                "field": change.field,
                "old_value": change.old_value,
                "new_value": change.new_value,
            }
            for change, name in rows
        ]
    }


def correct_period(db: Session, period_id: int, payload, admin_id: int):
    """管理者が期間の開始・終了・試験を直す。前と後を変更の記録に残す。"""
    period = db.get(StudyPeriod, period_id)
    if period is None:
        raise HTTPException(404, "学習期間が見つかりません。")
    check_version(period, payload.version)
    now = datetime.now(UTC)
    started = jst_day_start(payload.start_day)
    ended = jst_day_end(payload.end_day) if payload.end_day else None
    # 日付を変えていない境界は時刻も保ち、同日内の別期間へ広げない。
    original_start = utc(period.started_at)
    original_end = utc(period.ended_at) if period.ended_at else None
    if payload.start_day == original_start.astimezone(JST).date():
        started = original_start
    if (
        original_end is not None
        and payload.end_day == (original_end - timedelta(microseconds=1)).astimezone(JST).date()
    ):
        ended = original_end
    if period.ended_at is not None and ended is None:
        raise HTTPException(
            422,
            "終わった期間の終了日は空にできません。学習中に戻すときは学習状況を変えてください。",
        )
    if period.ended_at is None and ended is not None:
        raise HTTPException(
            422, "続いている期間は終了日を入れられません。学習中を外すと期間が終わります。"
        )
    if ended is not None and ended <= started:
        raise HTTPException(422, "終了日は開始日と同じか後にしてください。")
    others = db.scalars(
        select(StudyPeriod).where(
            StudyPeriod.user_id == period.user_id, StudyPeriod.period_id != period.period_id
        )
    )
    for other in others:
        other_end = utc(other.ended_at) if other.ended_at else None
        if (other_end is None or started < other_end) and (
            ended is None or utc(other.started_at) < ended
        ):
            raise HTTPException(409, "ほかの学習期間と重なります。日付を見直してください。")
    if utc(period.started_at) != started:
        log_change(
            db,
            period,
            admin_id,
            now,
            "started_at",
            utc(period.started_at).isoformat(),
            started.isoformat(),
        )
        period.started_at = started
    if period.ended_at is not None and utc(period.ended_at) != ended:
        log_change(
            db,
            period,
            admin_id,
            now,
            "ended_at",
            utc(period.ended_at).isoformat(),
            ended.isoformat(),
        )
        period.ended_at = ended
    if payload.exam_date_id != period.exam_date_id:
        exam = db.get(ExamDate, payload.exam_date_id) if payload.exam_date_id else None
        if payload.exam_date_id and exam is None:
            raise HTTPException(404, "試験日が見つかりません。")
        set_exam(db, period, exam, admin_id, now)
    commit(db)
    counts = answer_counts(
        db,
        [period.user_id],
        utc(period.started_at),
        utc(period.ended_at) if period.ended_at else None,
    )
    return public_period(period, counts.get(period.user_id))


def period_grades(db: Session, start_day: date, end_day: date):
    """管理者が決めた期間 [start_day, end_day] に一度でも学習中だった人の、期間内のすべての解答。"""
    if end_day < start_day:
        raise HTTPException(422, "終わりの日は始まりの日と同じか後にしてください。")
    start = jst_day_start(start_day)
    end = jst_day_end(end_day)
    periods = db.scalars(
        select(StudyPeriod).where(
            StudyPeriod.started_at < end,
            (StudyPeriod.ended_at.is_(None)) | (StudyPeriod.ended_at > start),
        )
    ).all()
    user_ids = sorted({period.user_id for period in periods})
    users = {
        user.user_id: user
        for user in db.scalars(
            select(User).where(User.user_id.in_(user_ids), User.deleted_at.is_(None))
        )
    }
    counts = answer_counts(db, list(users), start, end)
    exams: dict[int, set[str]] = {}
    for period in periods:
        if period.exam_name:
            exams.setdefault(period.user_id, set()).add(exam_label(period))
    items = []
    for uid in user_ids:
        if uid not in users:
            continue
        row = counts.get(uid, {"answered": 0, "correct": 0, "pending": 0})
        judged = row["answered"] - row["pending"]
        items.append(
            {
                "user_id": uid,
                "name": users[uid].name,
                "target_grade": users[uid].target_grade,
                "exams": sorted(exams.get(uid, set())),
                **row,
                "accuracy_rate": round(row["correct"] / judged * 100) if judged else None,
            }
        )
    total = {key: sum(item[key] for item in items) for key in ("answered", "correct", "pending")}
    judged = total["answered"] - total["pending"]
    return {
        "start_day": start_day.isoformat(),
        "end_day": end_day.isoformat(),
        "items": items,
        "total": {
            **total,
            "accuracy_rate": round(total["correct"] / judged * 100) if judged else None,
        },
    }
