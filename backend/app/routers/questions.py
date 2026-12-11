from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.questions import QuestionInput
from app.services.auth import require_admin
from app.services.database import MAX_PAGE, paginate
from app.services.questions import (
    delete_question,
    public_question,
    public_questions,
    question_listing,
    restore_question,
    save_question,
    target_question,
)

router = APIRouter(
    prefix="/api/admin/questions", tags=["admin-questions"], dependencies=[Depends(require_admin)]
)
write = [Depends(require_trusted_origin)]


@router.get("")
def list_questions(
    grade: int | None = Query(None, ge=1, le=2),
    year: int | None = Query(None, ge=2008),
    field_id: int | None = Query(None, gt=0),
    has_explanation: bool | None = None,
    deleted: bool = False,
    # 以下は分類のために足した絞り込み。省略できる
    subfield_id: int | None = Query(None, gt=0),
    classification_status: Literal["unchecked", "checked", "needs_review"] | None = None,
    question_type: Literal["fill_in", "short_answer", "correction"] | None = None,
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return paginate(
        db,
        question_listing(
            grade,
            year,
            field_id,
            has_explanation,
            deleted,
            subfield_id,
            classification_status,
            question_type,
        ),
        page,
        per_page,
        serialize_many=lambda questions: public_questions(db, questions),
    )


@router.get("/{question_id}")
def read_question(question_id: int, db: Session = Depends(get_db)):
    return public_question(db, target_question(db, question_id, True))


@router.put("/{question_id}", dependencies=write)
def update_question(question_id: int, payload: QuestionInput, db: Session = Depends(get_db)):
    return save_question(db, payload, question_id)


@router.delete("/{question_id}", status_code=204, dependencies=write)
def remove_question(question_id: int, db: Session = Depends(get_db)):
    delete_question(db, question_id)
    return Response(status_code=204)


@router.post("/{question_id}/restore", dependencies=write)
def recover_question(question_id: int, db: Session = Depends(get_db)):
    return restore_question(db, question_id)
