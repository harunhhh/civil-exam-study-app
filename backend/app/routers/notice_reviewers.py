"""管理者のお知らせ単位の採点ペア設定。"""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.announcements import AnnouncementQuestionSelection
from app.schemas.auth import CurrentUser
from app.schemas.mock_exam_reviewers import ReviewerAssignmentsInput
from app.services.auth import require_admin
from app.services.notice_reviewers import (
    list_notice_assignments,
    list_notice_question_assignments,
    save_notice_assignments,
    save_notice_question_assignments,
)

router = APIRouter(prefix="/api/admin/announcements", tags=["notice-reviewers"])
Id = Annotated[int, Path(gt=0, le=2**63 - 1)]


class NoticeReviewerInput(ReviewerAssignmentsInput):
    expected_updated_at: datetime
    notice_version: int = Field(gt=0)


class NoticeQuestionReviewerAssignment(BaseModel):
    examinee_user_id: int = Field(gt=0)
    reviewer_user_id: int | None = Field(default=None, gt=0)


class NoticeQuestionReviewerInput(BaseModel):
    assignments: list[NoticeQuestionReviewerAssignment] = Field(default_factory=list)
    grading_mode: Literal["peer", "individual"] = "peer"
    expected_updated_at: datetime
    notice_version: int = Field(gt=0)


@router.get("/{notice_id}/mock-exams/{source_id}/reviewer-assignments")
def listing(
    notice_id: Id,
    source_id: Id,
    admin: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return list_notice_assignments(db, notice_id, source_id, admin)


@router.put(
    "/{notice_id}/mock-exams/{source_id}/reviewer-assignments",
    dependencies=[Depends(require_trusted_origin)],
)
def save(
    notice_id: Id,
    source_id: Id,
    payload: NoticeReviewerInput,
    admin: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return save_notice_assignments(db, notice_id, source_id, admin, payload)


@router.get("/{notice_id}/reviewer-assignments")
def question_listing(
    notice_id: Id,
    admin: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return list_notice_question_assignments(db, notice_id, admin)


@router.put(
    "/{notice_id}/reviewer-assignments",
    dependencies=[Depends(require_trusted_origin)],
)
def question_save(
    notice_id: Id,
    payload: NoticeQuestionReviewerInput,
    admin: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return save_notice_question_assignments(db, notice_id, admin, payload)
class ReviewerOptionsInput(BaseModel):
    question_ids: list[int] = Field(default_factory=list, max_length=500)
    mock_exam_ids: list[int] = Field(default_factory=list, max_length=100)
    question_selections: list[AnnouncementQuestionSelection] = Field(default_factory=list)
    target_audience: Literal["learners", "all"] = "learners"


@router.post("/reviewer-options", dependencies=[Depends(require_trusted_origin)])
def options(
    payload: ReviewerOptionsInput,
    admin: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    from app.services.announcement_reviewers import reviewer_options

    return reviewer_options(db, payload)
