from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.models import ExamDate
from app.schemas.auth import CurrentUser
from app.schemas.exam_dates import ExamDateInput, LearnerExamSettingsInput
from app.services.auth import get_current_user, require_admin
from app.services.database import MAX_PAGE, paginate
from app.services.exam_dates import (
    delete_exam_date,
    get_learner_exam_settings,
    list_learner_exam_dates,
    next_exam_date,
    public_exam_date,
    save_exam_date,
    save_learner_exam_settings,
)

router = APIRouter(prefix="/api", tags=["exam-dates"])
admin_write = [Depends(require_admin), Depends(require_trusted_origin)]


@router.get("/exam-dates", dependencies=[Depends(get_current_user)])
def list_available_exam_dates(
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    include_past: bool = Query(False, description="過去の試験日を含めるか"),
    grade: Literal["1", "2"] | None = Query(None, description="級での絞り込み"),
    db: Session = Depends(get_db),
):
    """選択可能な試験日を、試験日順のページ付き一覧で返す（F22）。"""
    return list_learner_exam_dates(
        db, include_past=include_past, grade=grade, page=page, per_page=per_page
    )


@router.get("/exam-dates/next", dependencies=[Depends(get_current_user)])
def next_exam(db: Session = Depends(get_db)):
    return next_exam_date(db)


@router.get("/me/exam-settings")
def get_exam_settings(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    """学習者自身の受ける級・学習中フラグ・選んだ試験日一覧を取得する (F20, F21, F22)。"""
    return get_learner_exam_settings(db, user.id)


@router.put("/me/exam-settings")
def update_exam_settings(
    payload: LearnerExamSettingsInput,
    user: CurrentUser = Depends(get_current_user),
    _: None = Depends(require_trusted_origin),
    db: Session = Depends(get_db),
):
    """学習者自身の受ける級・学習中フラグ・選んだ試験日一覧を保存する (F20, F21, F22)。"""
    return save_learner_exam_settings(db, user.id, payload)


@router.get("/admin/exam-dates", dependencies=[Depends(require_admin)])
def list_exam_dates(
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return paginate(
        db,
        select(ExamDate).order_by(ExamDate.exam_date, ExamDate.exam_date_id),
        page,
        per_page,
        public_exam_date,
    )


@router.post("/admin/exam-dates", status_code=201, dependencies=admin_write)
def create_exam_date(payload: ExamDateInput, db: Session = Depends(get_db)):
    return save_exam_date(db, payload)


@router.put("/admin/exam-dates/{exam_date_id}", dependencies=admin_write)
def update_exam_date(exam_date_id: int, payload: ExamDateInput, db: Session = Depends(get_db)):
    return save_exam_date(db, payload, exam_date_id)


@router.delete("/admin/exam-dates/{exam_date_id}", status_code=204, dependencies=admin_write)
def remove_exam_date(exam_date_id: int, db: Session = Depends(get_db)):
    delete_exam_date(db, exam_date_id)
    return Response(status_code=204)
