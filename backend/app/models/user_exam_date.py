from datetime import datetime

from sqlalchemy import DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class UserExamDate(Base):
    """学習者が選んだ試験日（F21・F22）。1人でいくつでも選べ、試験日削除時はCASCADEで削除。"""

    __tablename__ = "user_exam_dates"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    exam_date_id: Mapped[int] = mapped_column(
        ForeignKey("exam_dates.exam_date_id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
