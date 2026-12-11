"""相互採点（F34）のAPIエンドポイント。"""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.models import User
from app.schemas.auth import CurrentUser
from app.schemas.peer_reviews import (
    BatchPeerReviewInput,
    DeliverySeenInput,
    PeerReviewInput,
    PeerReviewPage,
    PendingReviewCount,
)
from app.services.auth import get_current_user
from app.services.database import MAX_PAGE, commit
from app.services.peer_reviews import (
    count_pending_reviews,
    list_assigned_reviews,
    next_review_time,
    save_peer_review,
)

router = APIRouter(prefix="/api/peer-reviews", tags=["peer-reviews"])


@router.post("/batch", dependencies=[Depends(require_trusted_origin)])
def send_reviews(
    payload: BatchPeerReviewInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    identities = [(row.answer_log_id, row.experience_answer_id) for row in payload.reviews]
    if len(identities) != len(set(identities)):
        raise HTTPException(422, "同じ回答を複数回指定しています。")
    current = db.get(User, user.id)
    try:
        sent_at = next_review_time(db, payload.reviews, datetime.now(UTC))
        results = [
            save_peer_review(db, current, row, commit_result=False, reviewed_at=sent_at)
            for row in payload.reviews
        ]
        commit(db)
    except Exception:
        db.rollback()
        raise
    return {"items": results, "sent_count": len(results)}


@router.get("/assigned", response_model=PeerReviewPage, summary="採点者に指定された解答一覧")
def assigned_reviews(
    status: str = Query("all", pattern="^(all|pending|reviewed)$"),
    kind: str = Query("all", pattern="^(all|short_answer|experience)$"),
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(20, ge=1, le=100),
    learner_user_id: int | None = Query(None, ge=1, le=2**63 - 1),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user_obj = db.get(User, user.id)
    return list_assigned_reviews(
        db,
        current_user_obj,
        status=status,
        kind=kind,
        page=page,
        per_page=per_page,
        learner_user_id=learner_user_id,
    )


@router.get("/pending-count", response_model=PendingReviewCount, summary="採点待ち件数")
def pending_review_count(
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user_obj = db.get(User, user.id)
    count = count_pending_reviews(db, current_user_obj)
    return {"pending_count": count}


@router.post(
    "",
    dependencies=[Depends(require_trusted_origin)],
    summary="相互採点の判定を保存",
)
def submit_peer_review(
    payload: PeerReviewInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user_obj = db.get(User, user.id)
    return save_peer_review(db, current_user_obj, payload)


@router.get("/feedback-deliveries")
def feedback_deliveries(
    page: int = Query(1, ge=1, le=MAX_PAGE),
    unread_only: bool = False,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.services.feedback_deliveries import list_deliveries

    return list_deliveries(db, user.id, page, unread_only)


@router.get("/feedback-deliveries/{delivery_id}")
def feedback_delivery(
    delivery_id: str, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)
):
    from app.services.feedback_deliveries import delivery_detail

    return delivery_detail(db, user.id, delivery_id)


@router.post(
    "/feedback-deliveries/{delivery_id}/seen", dependencies=[Depends(require_trusted_origin)]
)
def seen_delivery(
    delivery_id: str,
    payload: DeliverySeenInput,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.services.feedback_deliveries import confirm_delivery

    return confirm_delivery(db, user.id, delivery_id, payload.items)
