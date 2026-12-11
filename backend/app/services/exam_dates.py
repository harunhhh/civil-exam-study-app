from datetime import UTC, datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import ExamDate, User, UserExamDate
from app.schemas.exam_dates import ExamDateInput, LearnerExamSettingsInput
from app.services.database import check_version, commit, paginate

JST = timezone(timedelta(hours=9))


def today_in_japan(now: datetime | None = None):
    return (now or datetime.now(JST)).astimezone(JST).date()


def public_exam_date(record: ExamDate):
    return {
        "exam_date_id": record.exam_date_id,
        "name": record.name,
        "exam_date": record.exam_date,
        "grade": record.grade,
        "version": record.version,
    }


def save_exam_date(db: Session, payload: ExamDateInput, exam_date_id: int | None = None):
    record = db.get(ExamDate, exam_date_id) if exam_date_id is not None else ExamDate()
    if record is None:
        raise HTTPException(404, "試験日が見つかりません。")
    existing = db.scalar(
        select(ExamDate).where(
            ExamDate.name == payload.name, ExamDate.exam_date == payload.exam_date
        )
    )
    if existing and existing.exam_date_id != exam_date_id:
        raise HTTPException(400, "同じ試験名・試験日が既に登録されています。")
    if exam_date_id is not None:
        # 読み込みが終わってから比べる（途中の読み込みで自動の書き込みが起きないように）
        check_version(record, payload.version)
    record.name, record.exam_date = payload.name, payload.exam_date
    record.grade = payload.grade
    db.add(record)
    commit(db)
    return public_exam_date(record)


def delete_exam_date(db: Session, exam_date_id: int):
    record = db.get(ExamDate, exam_date_id)
    if record is None:
        raise HTTPException(404, "試験日が見つかりません。")
    db.delete(record)
    commit(db)


def next_exam_date(db: Session):
    today = today_in_japan()
    record = db.scalar(
        select(ExamDate)
        .where(ExamDate.exam_date >= today)
        .order_by(ExamDate.exam_date, ExamDate.exam_date_id)
    )
    return (
        {**public_exam_date(record), "days_remaining": (record.exam_date - today).days}
        if record
        else None
    )


def list_learner_exam_dates(
    db: Session,
    include_past: bool = False,
    grade: str | None = None,
    page: int = 1,
    per_page: int = 20,
):
    """学習者が選択可能な試験日一覧を取得する (F22・Issue #232)。"""
    query = select(ExamDate)
    if not include_past:
        today = today_in_japan()
        query = query.where(ExamDate.exam_date >= today)
    if grade:
        query = query.where((ExamDate.grade == grade) | (ExamDate.grade.is_(None)))
    query = query.order_by(ExamDate.exam_date, ExamDate.exam_date_id)
    return paginate(db, query, page, per_page, public_exam_date)


def get_learner_exam_settings(db: Session, user_id: int):
    """学習者が選んだ級・学習中フラグ・選択した試験日一覧を取得する (F20, F21, F22)。"""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "ユーザが見つかりません。")

    today = today_in_japan()
    # 選択した試験日ID一覧
    selected_ids = list(
        db.scalars(select(UserExamDate.exam_date_id).where(UserExamDate.user_id == user_id)).all()
    )

    # 選択した試験日データ（試験日昇順）
    selected_dates = []
    if selected_ids:
        dates = db.scalars(
            select(ExamDate)
            .where(ExamDate.exam_date_id.in_(selected_ids))
            .order_by(ExamDate.exam_date, ExamDate.exam_date_id)
        ).all()
        for d in dates:
            days_remaining = (d.exam_date - today).days
            selected_dates.append({**public_exam_date(d), "days_remaining": days_remaining})

    return {
        "target_grade": user.target_grade,
        "is_studying": user.is_studying,
        "selected_exam_date_ids": selected_ids,
        "selected_exam_dates": selected_dates,
    }


def save_learner_exam_settings(db: Session, user_id: int, payload: LearnerExamSettingsInput):
    """学習者が選んだ級・学習中フラグ・選択した試験日一覧を保存する (F20, F21, F22)。"""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "ユーザが見つかりません。")

    user.target_grade = payload.target_grade
    user.is_studying = payload.is_studying

    # 既存の選択をクリア
    db.execute(delete(UserExamDate).where(UserExamDate.user_id == user_id))

    # 新しい選択を登録（実在する試験日のみ）
    if payload.selected_exam_date_ids:
        valid_date_ids = set(
            db.scalars(
                select(ExamDate.exam_date_id).where(
                    ExamDate.exam_date_id.in_(payload.selected_exam_date_ids)
                )
            ).all()
        )
        now_utc = datetime.now(UTC)
        for date_id in valid_date_ids:
            db.add(UserExamDate(user_id=user_id, exam_date_id=date_id, created_at=now_utc))

    # 学習中にしたら学習期間を始め、外したら終える。選んだ試験日とも結ぶ（17）
    from app.services.study_periods import sync_study_period

    db.flush()
    sync_study_period(db, user, user_id)
    commit(db)
    return get_learner_exam_settings(db, user_id)
