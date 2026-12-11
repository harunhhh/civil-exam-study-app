from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Announcement, Blank, FirstExamQuestion, Question, Report, User
from app.schemas.reports import ReportInput
from app.services.database import commit, utc


def format_era_year(year: int) -> str:
    if year >= 2019:
        return f"令和{year - 2018}年"
    if year >= 1989:
        return f"平成{year - 1988}年"
    return f"{year}年"


def public_report(db: Session, report: Report):
    user = db.get(User, report.user_id) if report.user_id else None
    if report.first_exam_question_id:
        first_q = db.get(FirstExamQuestion, report.first_exam_question_id)
        question_title = None
        if first_q:
            period_str = f" {first_q.period}" if first_q.period else ""
            question_title = f"{first_q.grade}級1次・{format_era_year(first_q.year)}{period_str}・第{first_q.number}問"
        return {
            "report_id": report.report_id,
            "user_id": report.user_id,
            "reporter_name": user.name if user and user.deleted_at is None else None,
            "question_id": report.first_exam_question_id,
            "first_exam_question_id": report.first_exam_question_id,
            "exam_type": "first",
            "question_title": question_title,
            "question_deleted": first_q is None or first_q.deleted_at is not None,
            "content": report.content,
            "status": report.status,
            "reported_at": utc(report.reported_at),
        }
    question = db.get(Question, report.question_id) if report.question_id else None
    question_title = None
    if question:
        question_title = f"{question.grade}級2次・{format_era_year(question.year)}・第{question.number}問"
    return {
        "report_id": report.report_id,
        "user_id": report.user_id,
        "reporter_name": user.name if user and user.deleted_at is None else None,
        "question_id": report.question_id,
        "first_exam_question_id": None,
        "exam_type": "second",
        "question_title": question_title,
        "question_deleted": question is None or question.deleted_at is not None,
        "content": report.content,
        "status": report.status,
        "reported_at": utc(report.reported_at),
    }


def create_report(db: Session, payload: ReportInput, user_id: int):
    is_first = payload.exam_type == "first"
    if not is_first and payload.exam_type is None:
        question = db.get(Question, payload.question_id)
        if question is None and db.get(FirstExamQuestion, payload.question_id):
            is_first = True

    if is_first:
        first_q = db.get(FirstExamQuestion, payload.question_id)
        if first_q is None or first_q.deleted_at is not None:
            raise HTTPException(404, "問題が見つかりません。")
        report = Report(
            user_id=user_id,
            question_id=None,
            first_exam_question_id=first_q.id,
            content=payload.content,
            status="open",
            reported_at=datetime.now(UTC),
        )
    else:
        question = db.get(Question, payload.question_id)
        if question is None or question.deleted_at is not None:
            raise HTTPException(404, "問題が見つかりません。")
        content = payload.content
        if payload.blank_id:
            blank = db.get(Blank, payload.blank_id)
            if blank is None or blank.question_id != payload.question_id:
                raise HTTPException(400, "この問題に属する空欄を指定してください。")
            content = f"[空欄 {blank.label}] {content}"
        report = Report(
            user_id=user_id,
            question_id=payload.question_id,
            first_exam_question_id=None,
            content=content,
            status="open",
            reported_at=datetime.now(UTC),
        )
    db.add(report)
    commit(db)
    result = public_report(db, report)
    return result


def resolve_report(db: Session, report_id: int, user_id: int | None = None):
    report = db.get(Report, report_id)
    if report is None:
        raise HTTPException(404, "修正報告が見つかりません。")
    if report.status != "resolved":
        report.status = "resolved"

        # 該当問題の特定（1次または2次）
        target_year = None
        target_number = None
        if report.first_exam_question_id:
            first_q = db.get(FirstExamQuestion, report.first_exam_question_id)
            if first_q:
                target_year = first_q.year
                target_number = first_q.number
        elif report.question_id:
            q = db.get(Question, report.question_id)
            if q:
                target_year = q.year
                target_number = q.number

        if target_year is not None and target_number is not None:
            era_str = format_era_year(target_year)
            title = f"問題修正のお知らせ（{era_str} 第{target_number}問）"
            content = f"ご報告いただいた問題（{era_str} 第{target_number}問）の表記・解説を修正しました。"
        else:
            title = "問題修正のお知らせ"
            content = "ご報告いただいた問題の表記・解説を修正しました。"

        now = datetime.now(UTC)
        announcement = Announcement(
            title=title,
            content=content,
            target_audience="all",
            starts_at=now,
            published_at=now,
            created_at=now,
            created_by_user_id=user_id,
            learning_tracking_enabled=False,
        )
        db.add(announcement)
    commit(db)
    return public_report(db, report)
