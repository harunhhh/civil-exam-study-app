"""F02の管理者専用API。"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.models import LoginSession, User
from app.schemas.auth import CurrentUser
from app.schemas.users import (
    PasswordReset,
    StudyStatusUpdate,
    TargetGradeUpdate,
    UserCreate,
    UserDetails,
)
from app.services.auth import require_admin
from app.services.database import MAX_PAGE, paginate
from app.services.user_csv import MAX_USER_CSV_BYTES, import_user_csv
from app.services.users import (
    delete_user,
    public_user,
    reset_password,
    restore_user,
    save_user,
    unlock_user,
    update_study_status,
    update_target_grade,
)

router = APIRouter(
    prefix="/api/admin/users", tags=["admin-users"], dependencies=[Depends(require_admin)]
)
write = [Depends(require_trusted_origin)]


@router.get("")
def list_users(
    deleted: bool = False,
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    statement = (
        select(User)
        .where(User.deleted_at.is_not(None) if deleted else User.deleted_at.is_(None))
        .order_by(User.user_id)
    )
    result = paginate(db, statement, page, per_page, public_user)
    ids = [item["user_id"] for item in result["items"]]
    active_ids = (
        set(
            db.scalars(
                select(LoginSession.user_id)
                .where(
                    LoginSession.user_id.in_(ids),
                    LoginSession.expires_at > datetime.now(UTC),
                    LoginSession.replaced_at.is_(None),
                )
                .distinct()
            )
        )
        if ids
        else set()
    )
    for item in result["items"]:
        item["has_active_session"] = (
            item["user_id"] in active_ids and not item["deleted_at"] and not item["locked_at"]
        )
    return result


@router.post("", status_code=201, dependencies=write)
def create_user(payload: UserCreate, db: Session = Depends(get_db)):
    return save_user(db, payload)


@router.post("/csv-import", dependencies=write)
async def create_users_csv(
    file: Annotated[UploadFile, File()],
    preview: bool = False,
    db: Session = Depends(get_db),
):
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(400, "CSVファイルを指定してください。")
    try:
        data = await file.read(MAX_USER_CSV_BYTES + 1)
    finally:
        await file.close()
    return await run_in_threadpool(import_user_csv, data, db, preview)


@router.put("/{user_id}", dependencies=write)
def update_user(user_id: int, payload: UserDetails, db: Session = Depends(get_db)):
    return save_user(db, payload, user_id)


@router.delete("/{user_id}", status_code=204, dependencies=write)
def remove_user(
    user_id: int, actor: CurrentUser = Depends(require_admin), db: Session = Depends(get_db)
):
    delete_user(db, user_id, actor.id)
    return Response(status_code=204)


@router.post("/{user_id}/restore", dependencies=write)
def recover_user(user_id: int, db: Session = Depends(get_db)):
    return restore_user(db, user_id)


@router.post("/{user_id}/reset-password", status_code=204, dependencies=write)
def change_password(user_id: int, payload: PasswordReset, db: Session = Depends(get_db)):
    reset_password(db, user_id, payload.password)
    return Response(status_code=204)


@router.post("/{user_id}/unlock", dependencies=write)
def release_lock(user_id: int, db: Session = Depends(get_db)):
    return unlock_user(db, user_id)


@router.patch("/{user_id}/study-status", dependencies=write)
def change_study_status(
    user_id: int,
    payload: StudyStatusUpdate,
    actor: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return update_study_status(db, user_id, payload, actor.id)


@router.patch("/{user_id}/target-grade", dependencies=write)
def change_target_grade(user_id: int, payload: TargetGradeUpdate, db: Session = Depends(get_db)):
    return update_target_grade(db, user_id, payload)
