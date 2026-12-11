from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.schemas.explanations import ExplanationRequest
from app.services.auth import require_admin
from app.services.explanations import update_explanations

router = APIRouter(
    prefix="/api/admin/questions",
    tags=["admin-explanations"],
    dependencies=[Depends(require_admin)],
)


@router.put("/{question_id}/explanations", dependencies=[Depends(require_trusted_origin)])
def explanations(
    question_id: int,
    payload: ExplanationRequest,
    actor: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return update_explanations(db, question_id, payload, actor.id)
