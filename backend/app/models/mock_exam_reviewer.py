from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MockExamReviewer(Base):
    """模擬試験で、答えた人ごとの採点者（F34）。管理者が手で決める。

    1人の答えを採点するのは1人。決めていない人の答えは、模擬試験の採点者
    （mock_exams.reviewer_user_id）が採点する。自分の答えは採点しない。
    """

    __tablename__ = "mock_exam_reviewers"
    __table_args__ = (CheckConstraint("examinee_user_id <> reviewer_user_id", name="not_self"),)

    mock_exam_id: Mapped[int] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="CASCADE"), primary_key=True
    )
    # 答えた人
    examinee_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    # その人の答えを採点する人
    reviewer_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), index=True
    )
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
