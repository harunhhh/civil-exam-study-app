from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.models import Field
from app.schemas.fields import FieldInput, FieldOrderInput
from app.services.auth import require_admin
from app.services.database import MAX_PAGE, paginate
from app.services.fields import delete_field, public_field, reorder_fields, save_field

router = APIRouter(
    prefix="/api/admin/fields", tags=["admin-fields"], dependencies=[Depends(require_admin)]
)
write = [Depends(require_trusted_origin)]


@router.get("")
def list_fields(
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    return paginate(
        db,
        select(Field).order_by(Field.display_order, Field.field_id),
        page,
        per_page,
        public_field,
    )


@router.post("", status_code=201, dependencies=write)
def create_field(payload: FieldInput, db: Session = Depends(get_db)):
    return save_field(db, payload)


@router.put("/order", dependencies=write)
def save_order(payload: FieldOrderInput, db: Session = Depends(get_db)):
    return reorder_fields(db, payload.field_ids)


@router.put("/{field_id}", dependencies=write)
def update_field(field_id: int, payload: FieldInput, db: Session = Depends(get_db)):
    return save_field(db, payload, field_id)


@router.delete("/{field_id}", status_code=204, dependencies=write)
def remove_field(field_id: int, db: Session = Depends(get_db)):
    delete_field(db, field_id)
    return Response(status_code=204)
