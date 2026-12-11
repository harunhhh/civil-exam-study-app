"""経験記述問題の選択・保存・採点依頼。本人IDは認証情報から取得する。"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.services.auth import get_current_user
from app.services.database import MAX_PAGE
from app.services.experience_questions import (
    available_questions,
    get_question,
    request_review,
    save_question_answer,
)

router = APIRouter()


class QuestionAnswerInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_id: int = Field(gt=0)
    expected_version: int = Field(gt=0)
    answers: list[Annotated[str, StringConstraints(max_length=5000)]] = Field(
        min_length=1, max_length=100
    )


class ReviewRequestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_updated_at: AwareDatetime


@router.get("/me/experience-questions")
def questions(
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return available_questions(db, page, per_page)


@router.get("/me/experience-questions/{question_id}")
def question(
    question_id: int, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
):
    return get_question(db, question_id)


@router.post(
    "/me/experience-question-answers",
    status_code=201,
    dependencies=[Depends(require_trusted_origin)],
)
def create_answer(
    payload: QuestionAnswerInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return save_question_answer(db, user.id, payload)


@router.post(
    "/me/experience-answers/{answer_id}/review-request",
    dependencies=[Depends(require_trusted_origin)],
)
def send_request(
    answer_id: int,
    payload: ReviewRequestInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return request_review(db, user.id, answer_id, payload.expected_updated_at)
