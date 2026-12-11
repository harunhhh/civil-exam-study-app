from sqlalchemy import ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AnnouncementFirstExamQuestion(Base):
    """お知らせにリンクとして付ける1次試験問題と順番。"""

    __tablename__ = "announcement_first_exam_questions"

    announcement_id: Mapped[int] = mapped_column(
        ForeignKey("announcements.announcement_id", ondelete="CASCADE"), primary_key=True
    )
    first_exam_question_id: Mapped[int] = mapped_column(
        ForeignKey("first_exam_questions.id", ondelete="CASCADE"), primary_key=True
    )
    order_num: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
