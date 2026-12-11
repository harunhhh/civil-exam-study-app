from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from pydantic import PositiveInt
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.services.announcement_learning import (
    add_current_recipients,
    progress,
    submitted_answers,
)
from app.services.auth import require_admin

router = APIRouter(
    prefix="/api/admin/announcements",
    tags=["announcement-learning"],
    dependencies=[Depends(require_admin)],
)


@router.get("/learning-progress")
def learning_progress_many(
    response: Response,
    ids: Annotated[list[PositiveInt], Query(min_length=1, max_length=50)],
    per_page: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """複数のお知らせの学習状況（1 ページ目）をまとめて返す。画面がお知らせの数だけ通信しないように。

    中身は 1 件ずつの learning-progress と同じ。見つからないお知らせは null にする
    （画面は null のものだけ 1 件ずつ取り直し、今までどおりのエラーを出す）。
    """
    response.headers["Cache-Control"] = "private, no-store"
    items = {}
    for notice_id in dict.fromkeys(ids):
        try:
            items[str(notice_id)] = progress(db, notice_id, 1, per_page)
        except HTTPException:
            items[str(notice_id)] = None
    return {"items": items}


@router.get("/{notice_id}/learning-progress")
def learning_progress(
    response: Response,
    notice_id: int = Path(gt=0, le=2**63 - 1),
    page: int = Query(1, ge=1, le=100000),
    per_page: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "private, no-store"
    return progress(db, notice_id, page, per_page)


@router.post("/{notice_id}/recipients", dependencies=[Depends(require_trusted_origin)])
def send_to_current_learners(
    notice_id: int = Path(gt=0, le=2**63 - 1),
    db: Session = Depends(get_db),
):
    """あとから学習中になった人を対象者に足す（お知らせが見えるようになり、集計にも入る）。"""
    return add_current_recipients(db, notice_id)


@router.get("/{notice_id}/learning-runs/{run_id}")
def learning_answers(
    run_id: str,
    response: Response,
    notice_id: int = Path(gt=0, le=2**63 - 1),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "private, no-store"
    return submitted_answers(db, notice_id, run_id)
