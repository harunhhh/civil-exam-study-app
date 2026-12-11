"""本人が終了済みの個人模試を管理者へ明示的に採点依頼する。"""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.services.auth import get_current_user
from app.services.personal_review_requests import send_request

router = APIRouter(prefix="/api", tags=["personal-review-requests"])


class ReviewRequestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int = Field(ge=1)


@router.post(
    "/me/mock-exam-attempts/{attempt_id}/review-request",
    dependencies=[Depends(require_trusted_origin)],
)
def request_review(
    attempt_id: str,
    payload: ReviewRequestInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return send_request(db, user.id, attempt_id, payload.version)
