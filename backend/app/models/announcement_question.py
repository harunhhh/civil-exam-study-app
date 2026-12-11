from sqlalchemy import JSON, ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AnnouncementQuestion(Base):
    """お知らせにリンクとして付ける問題と順番（F26）。"""

    __tablename__ = "announcement_questions"

    announcement_id: Mapped[int] = mapped_column(
        ForeignKey("announcements.announcement_id", ondelete="CASCADE"), primary_key=True
    )
    question_id: Mapped[int] = mapped_column(
        ForeignKey("questions.question_id", ondelete="CASCADE"), primary_key=True
    )
    order_num: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    # null は既存の大問全体。空配列ではなく、安定した小問IDを保存する。
    sub_question_ids: Mapped[list[int] | None] = mapped_column(JSON, nullable=True)
