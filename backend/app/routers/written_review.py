"""本人限定の振り返り検索。既存の履歴APIは変更しない。"""

from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.services.auth import get_current_user
from app.services.database import MAX_PAGE
from app.services.written_review import history

router = APIRouter()


@router.get("/me/written-review")
def own_history(
    kind: Literal["first", "second", "experience"] = "second",
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(10, ge=1, le=100),
    grade: int | None = Query(None, ge=1, le=2),
    year: int | None = Query(None, ge=2008),
    feedback: Literal["all", "yes", "no"] = "all",
    result: Literal["all", "correct", "incorrect", "pending"] = "all",
    answer_id: int | None = Query(None, ge=1),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return history(
        db,
        user.id,
        kind=kind,
        page=page,
        per_page=per_page,
        grade=grade,
        year=year,
        feedback=feedback,
        result=result,
        answer_id=answer_id,
    )
