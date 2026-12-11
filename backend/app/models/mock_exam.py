from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MockExam(Base):
    """模擬試験（F31・F34）。名前、級、時間制限（分）、相互採点者（1人）、公開可否。"""

    __tablename__ = "mock_exams"
    __table_args__ = (
        UniqueConstraint(
            "announcement_id", "source_mock_exam_id", name="uq_mock_exam_notice_source"
        ),
    )

    mock_exam_id: Mapped[int] = mapped_column(primary_key=True)
    # 配信ごとの独立した試験。従来の模試は両列NULLのまま維持する。
    announcement_id: Mapped[int | None] = mapped_column(
        ForeignKey(
            "announcements.announcement_id", name="fk_mock_exam_notice", ondelete="SET NULL"
        ),
        index=True,
    )
    source_mock_exam_id: Mapped[int | None] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", name="fk_mock_exam_source", ondelete="RESTRICT"),
        index=True,
    )
    title: Mapped[str] = mapped_column(String(100))
    # 級: "1", "2", または "both"
    grade: Mapped[str] = mapped_column(String(10))
    grading_mode: Mapped[str] = mapped_column(String(20), default="peer", server_default="peer")
    exam_stage: Mapped[str] = mapped_column(String(1), default="2", server_default="2")
    # 時間制限（分）
    time_limit_minutes: Mapped[int] = mapped_column(Integer, default=60, server_default="60")
    # 相互採点の採点者1人（管理者が指定）(F34)
    reviewer_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    is_published: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
