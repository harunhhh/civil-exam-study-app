from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AnnouncementReviewer(Base):
    __tablename__ = "announcement_reviewers"
    __table_args__ = (
        CheckConstraint(
            "reviewer_user_id IS NULL OR examinee_user_id <> reviewer_user_id",
            name="ck_announcement_reviewers_not_self",
        ),
    )

    announcement_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("announcements.announcement_id", ondelete="CASCADE"), primary_key=True
    )
    examinee_user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    reviewer_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL"), index=True, nullable=True
    )
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class AnnouncementAnswerAssignment(Base):
    __tablename__ = "announcement_answer_assignments"

    answer_log_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("answer_logs.answer_log_id", ondelete="CASCADE"), primary_key=True
    )
    announcement_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("announcements.announcement_id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    run_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("announcement_learning_runs.run_id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    reviewer_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL"), index=True, nullable=True
    )
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
