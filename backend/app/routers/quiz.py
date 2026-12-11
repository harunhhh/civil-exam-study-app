"""学習者向けの出題条件・問題出題API。"""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.quiz import image_file
from app.db.session import get_db
from app.models import Blank, BlankImage, Question, QuestionImage
from app.schemas.auth import CurrentUser
from app.schemas.quiz import FiltersResponse, QuizRequest, QuizSessionResponse
from app.services.auth import get_current_user
from app.services.quiz import (
    QuestionRepository,
    build_filters,
    build_quiz,
    get_question_repository,
)

router = APIRouter(prefix="/api", tags=["quiz"])


@router.get("/filters", response_model=FiltersResponse, summary="出題条件の候補一覧")
def filters(
    grade: int | None = Query(default=None, ge=1, le=2),
    exam_type: Literal["first", "second"] = Query(default="second"),
    _user: CurrentUser = Depends(get_current_user),
    repo: QuestionRepository = Depends(get_question_repository),
) -> FiltersResponse:
    """級の指定があれば、その級で利用可能な年度・分野を返す。"""
    return build_filters(repo, grade, exam_type=exam_type)


@router.post(
    "/quiz-sessions",
    response_model=QuizSessionResponse,
    summary="ランダム出題",
)
def quiz_sessions(
    payload: QuizRequest,
    _origin: None = Depends(require_trusted_origin),
    _user: CurrentUser = Depends(get_current_user),
    repo: QuestionRepository = Depends(get_question_repository),
) -> QuizSessionResponse:
    """正答・別解は含めず、問題とシャッフル済みの選択肢だけ返す。"""
    return build_quiz(payload, repo, user_id=_user.id)


@router.get(
    "/questions/{question_id}/images/{question_image_id}", summary="ログイン利用者向けの問題の図"
)
def question_image(
    question_id: int,
    question_image_id: int,
    _user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    image = db.get(QuestionImage, question_image_id)
    question = db.get(Question, question_id)
    if (
        image is None
        or image.question_id != question_id
        or question is None
        or question.deleted_at is not None
    ):
        raise HTTPException(404, "図が見つかりません。")
    return FileResponse(image_file(image), headers={"Cache-Control": "private, no-store"})


@router.get("/blank-images/{blank_image_id}", summary="ログイン利用者向けの解答の図")
def blank_image(
    blank_image_id: int,
    _user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """採点の結果で返した解答の図。削除済みの問題の図は返さない。"""
    image = db.get(BlankImage, blank_image_id)
    blank = db.get(Blank, image.blank_id) if image else None
    question = db.get(Question, blank.question_id) if blank else None
    if image is None or question is None or question.deleted_at is not None:
        raise HTTPException(404, "図が見つかりません。")
    return FileResponse(image_file(image), headers={"Cache-Control": "private, no-store"})
