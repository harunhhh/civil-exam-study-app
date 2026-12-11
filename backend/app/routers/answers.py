"""解答を受け取り、サーバーの採点結果を返す。"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.answers import AnswerRequest, AnswerResponse
from app.schemas.auth import CurrentUser
from app.services.answers import grade_answers
from app.services.auth import get_current_user

router = APIRouter(prefix="/api", tags=["answers"])


@router.post(
    "/answers", response_model=AnswerResponse, dependencies=[Depends(require_trusted_origin)]
)
def answers(
    payload: AnswerRequest,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return grade_answers(db, user.id, payload)
