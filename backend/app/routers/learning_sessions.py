"""本人の最新学習を保存・再開するAPI。既存の非保存出題APIは維持する。"""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.schemas.learning_session import LearningCommand, LearningResponse, LearningStart
from app.services.auth import get_current_user
from app.services.learning_sessions import latest_learning, start_learning, update_learning


def private_response(response: Response):
    response.headers["Cache-Control"] = "private, no-store"


router = APIRouter(
    prefix="/api/me/learning-sessions",
    tags=["learning-sessions"],
    dependencies=[Depends(private_response)],
)


@router.post("", response_model=LearningResponse, dependencies=[Depends(require_trusted_origin)])
def start(
    payload: LearningStart,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return start_learning(db, user.id, payload)


@router.get("/latest", response_model=LearningResponse | None)
def latest(
    grade: int = Query(ge=1, le=2),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return latest_learning(db, user.id, grade)


@router.patch(
    "/{session_id}", response_model=LearningResponse, dependencies=[Depends(require_trusted_origin)]
)
def update(
    session_id: UUID,
    payload: LearningCommand,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return update_learning(db, user.id, str(session_id), payload)
