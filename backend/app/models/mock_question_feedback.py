from datetime import datetime

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MockQuestionFeedback(Base):
    __tablename__ = "mock_question_feedback"
    __table_args__ = (
        UniqueConstraint("attempt_id", "unit_index", name="uq_mock_question_feedback_attempt_unit"),
        CheckConstraint("unit_index >= 0", name="unit_index"),
    )
    feedback_id: Mapped[int] = mapped_column(primary_key=True)
    attempt_id: Mapped[str] = mapped_column(
        ForeignKey("mock_exam_attempts.attempt_id", ondelete="RESTRICT")
    )
    unit_index: Mapped[int]
    reviewer_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL")
    )
    comment: Mapped[str | None] = mapped_column(String(500))
    content: Mapped[dict] = mapped_column(JSON)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    feedback_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
