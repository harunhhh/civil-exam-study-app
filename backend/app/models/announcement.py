from datetime import datetime
from typing import ClassVar

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Announcement(Base):
    """お知らせ（F26）。本文、届ける相手（学習者のみ・ユーザ全員）、書いた人、日時、表示する期限。"""

    __tablename__ = "announcements"

    __table_args__ = (
        Index("ix_announcements_publication", "published_at", "deleted_at", "starts_at"),
    )

    announcement_id: Mapped[int] = mapped_column(primary_key=True)
    learning_tracking_enabled: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="0"
    )
    mock_exam_id: Mapped[int | None] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="RESTRICT")
    )
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text)
    # 届ける相手: "learners"（学習者のみ）または "all"（ユーザ全員）
    target_audience: Mapped[str] = mapped_column(String(20), default="all", server_default="all")
    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    __mapper_args__: ClassVar[dict] = {"version_id_col": version, "version_id_generator": False}
