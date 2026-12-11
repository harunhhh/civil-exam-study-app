from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.services.auth import get_current_user
from app.services.database import MAX_PAGE
from app.services.question_browser import browse, update_marks

router = APIRouter(prefix="/api/me/question-browser", tags=["question-browser"])


class MarkUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    blank_ids: list[int] = Field(min_length=1, max_length=1000)
    manual: bool | None = None
    clear_wrong: bool = False


@router.get("")
def list_browser_questions(
    grade: int = Query(..., ge=1, le=2),
    year: int | None = Query(None, ge=2008),
    field: str | None = Query(None, max_length=100),
    exam_type: Literal["first", "second"] = Query(default="second"),
    period: str | None = Query(None, max_length=20),
    # 小分類で絞るとき（分野 field と一緒に使う）
    subfield_id: int | None = Query(None, ge=1),
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=50),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return browse(
        db,
        user.id,
        grade,
        year,
        field,
        page,
        per_page,
        exam_type=exam_type,
        period=period,
        subfield_id=subfield_id,
    )


@router.put("/marks", dependencies=[Depends(require_trusted_origin)])
def save_marks(
    payload: MarkUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return update_marks(db, user.id, payload.blank_ids, payload.manual, payload.clear_wrong)
