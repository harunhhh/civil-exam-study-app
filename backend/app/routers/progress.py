from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.schemas.progress import (
    AdminWrittenFeedbackInput,
    AnswerHistory,
    LearningProgress,
)
from app.services.auth import get_current_user, require_admin
from app.services.database import MAX_PAGE
from app.services.progress import (
    exam_date_grades,
    grade_records,
    learner_answers,
    learning_progress,
    save_learner_written_feedback,
)

router = APIRouter(prefix="/api", tags=["progress"])


@router.get(
    "/me/progress", response_model=LearningProgress, summary="自分の進捗（問題数と空欄の正答率）"
)
def my_progress(
    exam_type: Literal["all", "first", "second"] = Query(default="second"),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return learning_progress(db, user.id, exam_type=exam_type)


@router.get(
    "/admin/learners/{user_id}/answers",
    response_model=AnswerHistory,
    dependencies=[Depends(require_admin)],
)
def learner_history(
    user_id: int,
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    written_only: bool = Query(False, description="記述問題（短文記述）の履歴だけを返す"),
    exam_type: Literal["all", "first", "second"] = Query(default="second"),
    db: Session = Depends(get_db),
):
    return learner_answers(
        db, user_id, page, per_page, written_only=written_only, exam_type=exam_type
    )


@router.get("/me/answers", response_model=AnswerHistory)
def my_history(
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    written_only: bool = Query(False, description="記述問題（短文記述）の履歴だけを返す（F35）"),
    exam_type: Literal["all", "first", "second"] = Query(default="second"),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return learner_answers(
        db, user.id, page, per_page, own=True, written_only=written_only, exam_type=exam_type
    )


@router.get("/admin/grades/records", dependencies=[Depends(require_admin)])
def recent_grade_records(
    exam_type: Literal["all", "first", "second"] = Query(default="second"),
    db: Session = Depends(get_db),
):
    return grade_records(db, exam_type=exam_type)


@router.get("/admin/grades/exam-dates", dependencies=[Depends(require_admin)])
def grades_by_exam_date(
    exam_type: Literal["all", "first", "second"] = Query(default="second"),
    db: Session = Depends(get_db),
):
    """試験日ごとの成績 (F23)。どの試験日・どのユーザを見るかは画面で選ぶ。"""
    return exam_date_grades(db, exam_type=exam_type)


@router.post(
    "/admin/learners/{user_id}/written-feedback",
    dependencies=[Depends(require_admin), Depends(require_trusted_origin)],
    summary="成績確認で選択した学習者の記述・経験記述へ管理者フィードバックを保存（R23）",
)
def save_written_feedback(
    user_id: int,
    payload: AdminWrittenFeedbackInput,
    admin: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return save_learner_written_feedback(db, admin.id, user_id, payload)
