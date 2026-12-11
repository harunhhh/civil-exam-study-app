"""公開模試の受験。回答の保存・終了は本人だけ。"""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.image_paths import resolve_image_file
from app.core.request_origin import require_trusted_origin
from app.db import database_url
from app.db.session import get_db
from app.models import FirstExamQuestion
from app.schemas.auth import CurrentUser
from app.services.auth import get_current_user
from app.services.first_exam_images import choice_image_paths, explanation_image_paths, image_paths
from app.services.mock_exam_attempts import (
    get_attempt,
    public_attempt,
    public_exams,
    start_attempt,
    update_attempt,
    update_self_assessment,
)

router = APIRouter(prefix="/api", tags=["mock-exam-attempts"])


@router.get("/mock-exams/first-questions/{question_id}/image")
def first_image(
    question_id: int,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    index: int = Query(0, ge=0, le=19),
    choice: int | None = Query(None, ge=1, le=4),
    explanation: bool = False,
):
    row = db.get(FirstExamQuestion, question_id)
    try:
        if explanation and choice is not None:
            raise HTTPException(422, "問題・選択肢・解説の画像種別は1つだけ指定してください。")
        paths = (
            explanation_image_paths(row)
            if explanation
            else (image_paths(row) if choice is None else choice_image_paths(row).get(choice, []))
        )
        if index >= len(paths):
            raise ValueError()
        path = paths[index]
        image = resolve_image_file(database_url.DATA_DIR, path)
    except (ValueError, FileNotFoundError):
        raise HTTPException(404, "問題の図が見つかりません。") from None
    return FileResponse(image, headers={"Cache-Control": "private, no-store"})


class StartInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    section_key: Literal["main", "morning", "afternoon"] = "main"
    individual: bool = False
    retake: bool = False
    randomize: bool = False


class AttemptInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int = Field(ge=1)
    answers: dict[str, dict[str, str]] = Field(default_factory=dict)


class SelfAssessmentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    unit_index: int = Field(ge=0)
    blank_id: int
    is_correct: bool


@router.get("/mock-exams")
def listing(
    individual: bool = False,
    assigned_only: bool = False,
    include_expired: bool = False,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return public_exams(db, user.id, individual, assigned_only, include_expired)


@router.post("/mock-exams/{exam_id}/attempts", dependencies=[Depends(require_trusted_origin)])
def start(
    exam_id: int,
    payload: StartInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return start_attempt(
        db,
        user.id,
        exam_id,
        payload.section_key,
        payload.individual,
        payload.retake,
        payload.randomize,
    )


@router.get("/me/mock-exam-attempts/{attempt_id}")
def read(
    attempt_id: str, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
):
    return public_attempt(get_attempt(db, user.id, attempt_id))


@router.put("/me/mock-exam-attempts/{attempt_id}", dependencies=[Depends(require_trusted_origin)])
def draft(
    attempt_id: str,
    payload: AttemptInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return update_attempt(db, user.id, attempt_id, payload)


@router.post(
    "/me/mock-exam-attempts/{attempt_id}/finish", dependencies=[Depends(require_trusted_origin)]
)
def finish(
    attempt_id: str,
    payload: AttemptInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return update_attempt(db, user.id, attempt_id, payload, finish=True)


@router.put(
    "/me/mock-exam-attempts/{attempt_id}/self-assessment",
    dependencies=[Depends(require_trusted_origin)],
)
def submit_self_assessment(
    attempt_id: str,
    payload: SelfAssessmentInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return update_self_assessment(
        db, user.id, attempt_id, payload.unit_index, payload.blank_id, payload.is_correct
    )

