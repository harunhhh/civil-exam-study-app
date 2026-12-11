from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ExperienceAnswer(Base):
    """経験記述の答え（F35）。

    書いた人、フォーマット、本文、保存・更新日時。本人と管理者（模擬試験の答えはその採点者も）だけが見られる。
    """

    __tablename__ = "experience_answers"

    experience_answer_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), index=True
    )
    experience_format_id: Mapped[int] = mapped_column(
        ForeignKey("experience_formats.experience_format_id", ondelete="CASCADE"), index=True
    )
    content: Mapped[str] = mapped_column(Text)
    mock_exam_id: Mapped[int | None] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
