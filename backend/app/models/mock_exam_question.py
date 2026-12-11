from sqlalchemy import ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MockExamQuestion(Base):
    """模擬試験に入れる大問と順番（F31）。"""

    __tablename__ = "mock_exam_questions"

    mock_exam_id: Mapped[int] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="CASCADE"), primary_key=True
    )
    question_id: Mapped[int] = mapped_column(
        ForeignKey("questions.question_id", ondelete="CASCADE"), primary_key=True
    )
    order_num: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
