from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.models import Report
from app.schemas.auth import CurrentUser
from app.schemas.reports import ReportInput, ReportUpdate
from app.services.auth import get_current_user, require_admin
from app.services.database import MAX_PAGE, paginate
from app.services.reports import create_report, public_report, resolve_report

router = APIRouter(prefix="/api", tags=["reports"])


@router.post("/reports", status_code=201, dependencies=[Depends(require_trusted_origin)])
def report_problem(
    payload: ReportInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return create_report(db, payload, user.id)


@router.get("/reports/open")
def list_open_reports(
    db: Session = Depends(get_db),
    user: CurrentUser = Depends(get_current_user),
):
    """全員が閲覧可能な、現在受付中の問題修正報告一覧（未対応のみ、閲覧専用）。"""
    statement = (
        select(Report)
        .where(Report.status == "open")
        .order_by(Report.reported_at.desc(), Report.report_id.desc())
        .limit(50)
    )
    reports = db.scalars(statement).all()
    items = []
    for r in reports:
        item = public_report(db, r)
        item["reporter_name"] = None
        items.append(item)
    return items


@router.get("/admin/reports", dependencies=[Depends(require_admin)])
def list_reports(
    status: Literal["open", "resolved"] | None = None,
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    statement = select(Report).order_by(Report.reported_at.desc(), Report.report_id.desc())
    if status:
        statement = statement.where(Report.status == status)
    return paginate(db, statement, page, per_page, lambda report: public_report(db, report))


@router.patch(
    "/admin/reports/{report_id}",
    dependencies=[Depends(require_admin), Depends(require_trusted_origin)],
)
def update_report(
    report_id: int,
    payload: ReportUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return resolve_report(db, report_id, user_id=user.id)
