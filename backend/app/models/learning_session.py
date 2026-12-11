"""利用者・級ごとに保持する最新の学習。ログイン用sessionsとは別に管理する。"""

from datetime import datetime
from typing import ClassVar

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LearningSession(Base):
    __tablename__ = "learning_sessions"
    __table_args__ = (
        UniqueConstraint("user_id", "grade"),
        CheckConstraint("grade IN (1, 2)", name="grade"),
    )

    session_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="CASCADE"))
    grade: Mapped[int]
    # 正答を含まない出題スナップショットと、サーバーが確定した進捗。
    state: Mapped[dict] = mapped_column(JSON)
    # 正答も含む元問題のハッシュは内部用。APIレスポンスには含めない。
    fingerprints: Mapped[dict] = mapped_column(JSON)
    last_operation: Mapped[str | None] = mapped_column(String(36))
    last_payload: Mapped[str | None] = mapped_column(String(64))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(default=1)
    __mapper_args__: ClassVar[dict] = {"version_id_col": version, "version_id_generator": False}
