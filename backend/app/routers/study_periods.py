"""学習期間（17）。本人の期間ごとの成績、管理者の訂正、期間を指定した全体の集計。"""

from datetime import date

from fastapi import APIRouter, Depends, Path, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.schemas.auth import CurrentUser
from app.services.auth import get_current_user, require_admin
from app.services.study_periods import (
    correct_period,
    list_periods,
    period_changes,
    period_grades,
)

router = APIRouter(prefix="/api", tags=["study-periods"])


class StudyPeriodCorrection(BaseModel):
    """管理者が直す内容。日付は日本時間の日で受け取り、開始日の0時〜終了日の翌日0時にする。"""

    model_config = ConfigDict(extra="forbid")
    start_day: date
    end_day: date | None = None
    exam_date_id: int | None = Field(default=None, gt=0)
    version: int = Field(gt=0)


def private(response: Response):
    response.headers["Cache-Control"] = "private, no-store"


@router.get("/me/study-periods", dependencies=[Depends(private)])
def own_periods(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    """本人の学習期間ごとの成績（振り返り用）。"""
    return list_periods(db, user.id)


@router.get(
    "/admin/users/{user_id}/study-periods",
    dependencies=[Depends(require_admin), Depends(private)],
)
def learner_periods(user_id: int = Path(gt=0, le=2**63 - 1), db: Session = Depends(get_db)):
    return list_periods(db, user_id)


@router.get(
    "/admin/study-periods/{period_id}/changes",
    dependencies=[Depends(require_admin), Depends(private)],
)
def changes(period_id: int = Path(gt=0, le=2**63 - 1), db: Session = Depends(get_db)):
    return period_changes(db, period_id)


@router.patch(
    "/admin/study-periods/{period_id}",
    dependencies=[Depends(require_trusted_origin)],
)
def correct(
    payload: StudyPeriodCorrection,
    period_id: int = Path(gt=0, le=2**63 - 1),
    actor: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """設定忘れや誤操作で違ってしまった期間を、管理者が直す。"""
    return correct_period(db, period_id, payload, actor.id)


@router.get(
    "/admin/grades/study-periods",
    dependencies=[Depends(require_admin), Depends(private)],
)
def grades(
    start_day: date = Query(),
    end_day: date = Query(),
    db: Session = Depends(get_db),
):
    """指定した期間に一度でも学習中だった人の、期間内のすべての解答を数える。"""
    return period_grades(db, start_day, end_day)
