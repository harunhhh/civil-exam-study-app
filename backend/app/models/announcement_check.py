from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AnnouncementCheck(Base):
    """学習者がお知らせに付けたチェックマーク（F26）。手動または問題回答完了による自動。"""

    __tablename__ = "announcement_checks"

    announcement_id: Mapped[int] = mapped_column(
        ForeignKey("announcements.announcement_id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # 付け方: "manual"（手動）または "auto"（問題を解き終えて自動）
    check_method: Mapped[str] = mapped_column(String(20), default="manual", server_default="manual")
