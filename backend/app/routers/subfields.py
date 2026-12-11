from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.subfields import SubfieldInput, SubfieldOrderInput
from app.services.auth import require_admin
from app.services.database import MAX_PAGE, paginate
from app.services.subfields import (
    delete_subfield,
    public_subfields,
    reorder_subfields,
    save_subfield,
    subfield_listing,
)

router = APIRouter(
    prefix="/api/admin/subfields", tags=["admin-subfields"], dependencies=[Depends(require_admin)]
)
write = [Depends(require_trusted_origin)]


@router.get("")
def list_subfields(
    field_id: int | None = Query(None, gt=0),
    page: int = Query(1, ge=1, le=MAX_PAGE),
    # 小分類は全部で100個ほどあるので、1回で取れるよう上限を大きめにする
    per_page: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    # ページの小分類をまとめて組み立てる（1 件ずつだと大分類の SELECT が件数分出る）
    result = paginate(db, subfield_listing(field_id), page, per_page, lambda subfield: subfield)
    result["items"] = public_subfields(db, result["items"])
    return result


@router.post("", status_code=201, dependencies=write)
def create_subfield(payload: SubfieldInput, db: Session = Depends(get_db)):
    return save_subfield(db, payload)


@router.put("/order", dependencies=write)
def save_order(payload: SubfieldOrderInput, db: Session = Depends(get_db)):
    return reorder_subfields(db, payload.field_id, payload.subfield_ids)


@router.put("/{subfield_id}", dependencies=write)
def update_subfield(subfield_id: int, payload: SubfieldInput, db: Session = Depends(get_db)):
    return save_subfield(db, payload, subfield_id)


@router.delete("/{subfield_id}", status_code=204, dependencies=write)
def remove_subfield(subfield_id: int, db: Session = Depends(get_db)):
    delete_subfield(db, subfield_id)
    return Response(status_code=204)
