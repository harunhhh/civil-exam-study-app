"""経験記述のフォーマット（A11）と答えの保存・振り返り（S07）のAPI（F35）。"""

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.routers.experience_questions import router as experience_questions_router
from app.routers.written_review import router as written_review_router
from app.schemas.auth import CurrentUser
from app.schemas.experience import ExperienceAnswerInput, ExperienceFormatInput
from app.services.auth import get_current_user, require_admin
from app.services.database import MAX_PAGE
from app.services.experience import (
    delete_format,
    learner_experience_answers,
    list_formats,
    save_answer,
    save_format,
)

router = APIRouter(prefix="/api", tags=["experience"])
admin_write = [Depends(require_admin), Depends(require_trusted_origin)]
router.include_router(written_review_router)
router.include_router(experience_questions_router)


@router.get("/admin/experience-formats", dependencies=[Depends(require_admin)])
def admin_formats(db: Session = Depends(get_db)):
    return list_formats(db, active_only=False)


@router.post("/admin/experience-formats", status_code=201, dependencies=admin_write)
def create_format(payload: ExperienceFormatInput, db: Session = Depends(get_db)):
    return save_format(db, payload)


@router.put("/admin/experience-formats/{format_id}", dependencies=admin_write)
def update_format(format_id: int, payload: ExperienceFormatInput, db: Session = Depends(get_db)):
    return save_format(db, payload, format_id)


@router.delete("/admin/experience-formats/{format_id}", status_code=204, dependencies=admin_write)
def remove_format(format_id: int, db: Session = Depends(get_db)):
    delete_format(db, format_id)
    return Response(status_code=204)


@router.get("/experience-formats", dependencies=[Depends(get_current_user)])
def active_formats(db: Session = Depends(get_db)):
    """学習者に出す（管理者が指定した）フォーマットだけ。"""
    return list_formats(db, active_only=True)


@router.post("/me/experience-answers", status_code=201)
def create_answer(
    payload: ExperienceAnswerInput,
    user: CurrentUser = Depends(get_current_user),
    _: None = Depends(require_trusted_origin),
    db: Session = Depends(get_db),
):
    return save_answer(db, user.id, payload)


@router.put("/me/experience-answers/{answer_id}")
def update_answer(
    answer_id: int,
    payload: ExperienceAnswerInput,
    user: CurrentUser = Depends(get_current_user),
    _: None = Depends(require_trusted_origin),
    db: Session = Depends(get_db),
):
    return save_answer(db, user.id, payload, answer_id)


@router.get("/admin/learners/{user_id}/experience-answers", dependencies=[Depends(require_admin)])
def learner_answers(
    user_id: int,
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return learner_experience_answers(db, user_id, page, per_page)
