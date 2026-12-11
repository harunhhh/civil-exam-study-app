"""模試の部ごとの受験。完了時だけ回答を確定し、採点待ち通知につなぐ。"""

from datetime import datetime
from typing import ClassVar

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MockExamAttempt(Base):
    __tablename__ = "mock_exam_attempts"
    __table_args__ = (
        UniqueConstraint(
            "mock_exam_id",
            "user_id",
            "section_key",
            "purpose",
            name="uq_mock_attempt_person_section_purpose",
        ),
        CheckConstraint("purpose IN ('assigned', 'personal')", name="purpose"),
    )
    attempt_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    mock_exam_id: Mapped[int] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="RESTRICT")
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="RESTRICT"))
    section_key: Mapped[str] = mapped_column(String(20))
    purpose: Mapped[str] = mapped_column(String(12), default="assigned", server_default="assigned")
    state: Mapped[dict] = mapped_column(JSON)
    answers: Mapped[dict] = mapped_column(JSON, default=dict)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    __mapper_args__: ClassVar[dict] = {"version_id_col": version, "version_id_generator": False}
