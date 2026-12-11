"""認証済み本人の中間目標。対象ユーザIDはリクエストから受け取らない。"""

from fastapi import APIRouter, Depends
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.models import StudyGoal
from app.schemas.auth import CurrentUser
from app.schemas.study_goal import StudyGoalValue
from app.services.auth import get_current_user
from app.services.database import commit

router = APIRouter(prefix="/api/me/study-goal", tags=["study-goal"])


@router.get("", response_model=StudyGoalValue, summary="自分の中間目標を取得")
def read_goal(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    record = db.get(StudyGoal, user.id)
    return StudyGoalValue(goal=record.goal if record else "")


@router.put(
    "",
    response_model=StudyGoalValue,
    summary="自分の中間目標を保存（空欄でクリア）",
    dependencies=[Depends(require_trusted_origin)],
)
def write_goal(
    payload: StudyGoalValue,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # 初回保存同士が重なっても、本人の行を原子的に作成・更新する。
    statement = insert(StudyGoal).values(user_id=user.id, goal=payload.goal)
    db.execute(
        statement.on_conflict_do_update(
            index_elements=[StudyGoal.user_id], set_={"goal": payload.goal}
        )
    )
    commit(db)
    return payload
