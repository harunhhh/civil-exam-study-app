"""本人の中間目標。ユーザ管理の更新回数とは分離して保存する。"""

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class StudyGoal(Base):
    __tablename__ = "study_goals"
    __table_args__ = (CheckConstraint("length(goal) <= 80", name="goal_length"),)

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    goal: Mapped[str] = mapped_column(String(80), nullable=False)
