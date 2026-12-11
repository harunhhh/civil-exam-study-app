"""模擬試験の部と、既存問題／経験記述フォーマットから選ぶ出題順。"""

from sqlalchemy import CheckConstraint, ForeignKey, ForeignKeyConstraint, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MockExamSection(Base):
    __tablename__ = "mock_exam_sections"
    __table_args__ = (
        CheckConstraint("section_key IN ('main', 'morning', 'afternoon')", name="section_key"),
        CheckConstraint("time_limit_minutes BETWEEN 1 AND 480", name="time_limit"),
    )
    mock_exam_id: Mapped[int] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="CASCADE"), primary_key=True
    )
    section_key: Mapped[str] = mapped_column(String(20), primary_key=True)
    time_limit_minutes: Mapped[int] = mapped_column(Integer)
    slot_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class MockExamItem(Base):
    __tablename__ = "mock_exam_items"
    __table_args__ = (
        ForeignKeyConstraint(
            ["mock_exam_id", "section_key"],
            ["mock_exam_sections.mock_exam_id", "mock_exam_sections.section_key"],
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "(question_id IS NOT NULL AND experience_format_id IS NULL AND first_exam_question_id IS NULL) OR "
            "(question_id IS NULL AND experience_format_id IS NOT NULL AND first_exam_question_id IS NULL) OR "
            "(question_id IS NULL AND experience_format_id IS NULL AND first_exam_question_id IS NOT NULL)",
            name="one_source",
        ),
        CheckConstraint("order_num > 0", name="order_num"),
    )
    mock_exam_id: Mapped[int] = mapped_column(primary_key=True)
    section_key: Mapped[str] = mapped_column(String(20), primary_key=True)
    order_num: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int | None] = mapped_column(
        ForeignKey("questions.question_id", ondelete="RESTRICT")
    )
    sub_question_number: Mapped[int | None] = mapped_column(Integer)
    first_exam_question_id: Mapped[int | None] = mapped_column(
        ForeignKey("first_exam_questions.id", ondelete="RESTRICT")
    )
    experience_format_id: Mapped[int | None] = mapped_column(
        ForeignKey("experience_formats.experience_format_id", ondelete="RESTRICT")
    )
