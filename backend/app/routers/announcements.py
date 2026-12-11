from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.announcements import (
    AnnouncementCheckInput,
    AnnouncementCompletionInput,
    AnnouncementInput,
    AnnouncementUpdate,
    AnnouncementVersionInput,
)
from app.schemas.auth import CurrentUser
from app.services.announcements import AnnouncementStore
from app.services.auth import get_current_user, require_admin

router = APIRouter(prefix="/api", tags=["announcements"])
NoticeId = Annotated[int, Path(gt=0, le=2**63 - 1)]


def get_store(db: Session = Depends(get_db)):
    return AnnouncementStore(db)


@router.put("/admin/announcements/{notice_id}", dependencies=[Depends(require_trusted_origin)])
def update_notice(
    notice_id: NoticeId,
    payload: AnnouncementUpdate,
    user: CurrentUser = Depends(require_admin),
    store=Depends(get_store),
):
    return store.update(notice_id, user, payload)


@router.get("/announcements")
def notices(
    page: int = Query(1, ge=1, le=100000),
    user: CurrentUser = Depends(get_current_user),
    store=Depends(get_store),
):
    return store.listing(user, page=page)


@router.get("/admin/announcements")
def admin_notices(
    deleted: bool = Query(False),
    linked_only: bool = False,
    linked_status: str = Query("all", pattern="^(all|published|expired)$"),
    ended: bool | None = Query(None),
    page: int = Query(1, ge=1, le=100000),
    user: CurrentUser = Depends(require_admin),
    store=Depends(get_store),
):
    if deleted:
        return store.listing(user, admin=True, page=page, deleted=True)
    return store.listing(
        user,
        admin=True,
        page=page,
        linked_only=linked_only,
        linked_status=linked_status,
        ended=ended,
    )


@router.post(
    "/admin/announcements", status_code=201, dependencies=[Depends(require_trusted_origin)]
)
def create(
    payload: AnnouncementInput, user: CurrentUser = Depends(require_admin), store=Depends(get_store)
):
    return store.create(payload, user)


@router.delete(
    "/admin/announcements/{notice_id}",
    status_code=204,
    dependencies=[Depends(require_trusted_origin)],
)
def remove(
    notice_id: NoticeId,
    version: int | None = Query(None, gt=0),
    user: CurrentUser = Depends(require_admin),
    store=Depends(get_store),
):
    if version is None:
        store.remove(notice_id, user)
    else:
        store.remove(notice_id, user, version=version)
    return Response(status_code=204)


@router.put("/announcements/{notice_id}/check", dependencies=[Depends(require_trusted_origin)])
def check(
    notice_id: NoticeId,
    payload: AnnouncementCheckInput,
    user: CurrentUser = Depends(get_current_user),
    store=Depends(get_store),
):
    return store.check(notice_id, user, payload.checked)


@router.post("/announcements/{notice_id}/complete", dependencies=[Depends(require_trusted_origin)])
def complete(
    notice_id: NoticeId,
    payload: AnnouncementCompletionInput,
    user: CurrentUser = Depends(get_current_user),
    store=Depends(get_store),
):
    return store.complete(notice_id, user, payload.session_id)


@router.post("/announcements/{notice_id}/practice", dependencies=[Depends(require_trusted_origin)])
def practice(
    notice_id: NoticeId, user: CurrentUser = Depends(get_current_user), store=Depends(get_store)
):
    return store.practice(notice_id, user)


@router.get("/announcements/{notice_id}/practice")
def resume(
    notice_id: NoticeId, user: CurrentUser = Depends(get_current_user), store=Depends(get_store)
):
    return store.resume(notice_id, user)


@router.post(
    "/admin/announcements/{notice_id}/restore", dependencies=[Depends(require_trusted_origin)]
)
def restore(
    notice_id: NoticeId,
    payload: AnnouncementVersionInput,
    user: CurrentUser = Depends(require_admin),
    store=Depends(get_store),
):
    return store.restore(notice_id, user, payload.version)
