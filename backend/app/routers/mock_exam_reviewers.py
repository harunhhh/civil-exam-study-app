"""模擬試験で、答えた人ごとの採点者を管理者が決めるAPI（F34）。"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.schemas.mock_exam_reviewers import ReviewerAssignmentsInput
from app.services.auth import require_admin
from app.services.mock_exam_reviewers import list_assignments, save_assignments

router = APIRouter(
    prefix="/api/admin/mock-exams/{mock_exam_id}/reviewer-assignments",
    tags=["mock-exam-reviewers"],
    dependencies=[Depends(require_admin)],
)


@router.get("")
def assignments(mock_exam_id: int, db: Session = Depends(get_db)):
    return list_assignments(db, mock_exam_id)


@router.put("", dependencies=[Depends(require_trusted_origin)])
def update_assignments(
    mock_exam_id: int,
    payload: ReviewerAssignmentsInput,
    db: Session = Depends(get_db),
    admin: CurrentUser = Depends(require_admin),
):
    return save_assignments(db, mock_exam_id, payload, admin.id)
