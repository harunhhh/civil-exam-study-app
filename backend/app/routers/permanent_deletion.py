"""管理対象の完全削除（管理者限定・影響確認つき。バックアップは取らない）。"""

from typing import Literal

from fastapi import APIRouter, Depends, Path
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.services.auth import require_admin
from app.services.permanent_deletion import permanently_delete, preview

router = APIRouter(prefix="/api/admin/deleted-records", tags=["permanent-deletion"])
Kind = Literal["users", "questions", "first-questions", "announcements", "mock-exams", "reports"]


class DeletionConfirmation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fingerprint: str = Field(min_length=64, max_length=64)
    confirmation: Literal[True, "完全削除"]


@router.get("/{kind}/{record_id}")
def deletion_preview(
    kind: Kind,
    record_id: int = Path(gt=0),
    actor: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return preview(db, kind, record_id, actor.id)


@router.delete("/{kind}/{record_id}", dependencies=[Depends(require_trusted_origin)])
def deletion(
    kind: Kind,
    payload: DeletionConfirmation,
    record_id: int = Path(gt=0),
    actor: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return permanently_delete(
        db, kind, record_id, actor.id, payload.fingerprint, payload.confirmation
    )
