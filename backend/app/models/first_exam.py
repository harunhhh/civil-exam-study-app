from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class FirstExamQuestion(Base):
    """一次試験（学科試験・四肢択一）の問題。"""

    __tablename__ = "first_exam_questions"
    __table_args__ = (
        UniqueConstraint(
            "grade",
            "year",
            "period",
            "number",
            name="uq_first_exam_questions_grade_year_period_number",
        ),
        CheckConstraint("grade IN (1, 2)", name="ck_first_exam_questions_grade"),
        CheckConstraint(
            "correct_choice BETWEEN 1 AND 4",
            name="ck_first_exam_questions_correct_choice",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    grade: Mapped[int] = mapped_column(Integer, nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    period: Mapped[str] = mapped_column(String(10), server_default="", default="", nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    exam_section: Mapped[str | None] = mapped_column(String(50), nullable=True)
    field_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("fields.field_id", ondelete="SET NULL"), nullable=True, index=True
    )
    subfield_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("subfields.subfield_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    choice_1: Mapped[str] = mapped_column(Text, nullable=False)
    choice_2: Mapped[str] = mapped_column(Text, nullable=False)
    choice_3: Mapped[str] = mapped_column(Text, nullable=False)
    choice_4: Mapped[str] = mapped_column(Text, nullable=False)
    correct_choice: Mapped[int] = mapped_column(Integer, nullable=False)
    alt_choices: Mapped[str | None] = mapped_column(String(50), nullable=True)
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    image_file: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
    )

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    answer_logs: Mapped[list["FirstExamAnswerLog"]] = relationship(
        "FirstExamAnswerLog", back_populates="question", cascade="all, delete-orphan"
    )
    image_rows: Mapped[list["FirstExamQuestionImage"]] = relationship(
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="FirstExamQuestionImage.display_order",
    )
    choice_image_rows: Mapped[list["FirstExamChoiceImage"]] = relationship(
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="FirstExamChoiceImage.choice_number, FirstExamChoiceImage.display_order",
    )

    explanation_image_rows: Mapped[list["FirstExamExplanationImage"]] = relationship(
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="FirstExamExplanationImage.display_order",
    )

    @property
    def explanation_images(self) -> list[str]:
        return [row.image_path for row in self.explanation_image_rows]

    @property
    def choice_images(self) -> dict[int, list[str]]:
        result = {}
        for image in self.choice_image_rows:
            result.setdefault(image.choice_number, []).append(image.image_path)
        return result

    @property
    def image_files(self) -> list[str]:
        return [row.image_path for row in self.image_rows] or (
            [self.image_file] if self.image_file else []
        )


class FirstExamQuestionImage(Base):
    __tablename__ = "first_exam_question_images"
    __table_args__ = (
        UniqueConstraint("question_id", "image_path", name="uq_first_image_path"),
        UniqueConstraint("question_id", "display_order", name="uq_first_image_order"),
        CheckConstraint("display_order BETWEEN 0 AND 19", name="ck_first_image_order"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(
        ForeignKey("first_exam_questions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    image_path: Mapped[str] = mapped_column(String(255), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False)


class FirstExamChoiceImage(Base):
    __tablename__ = "first_exam_choice_images"
    __table_args__ = (
        UniqueConstraint(
            "question_id", "choice_number", "image_path", name="uq_first_choice_image_path"
        ),
        UniqueConstraint(
            "question_id", "choice_number", "display_order", name="uq_first_choice_image_order"
        ),
        CheckConstraint("choice_number BETWEEN 1 AND 4", name="ck_first_choice_image_number"),
        CheckConstraint("display_order BETWEEN 0 AND 19", name="ck_first_choice_image_order"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(
        ForeignKey("first_exam_questions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    choice_number: Mapped[int] = mapped_column(Integer, nullable=False)
    image_path: Mapped[str] = mapped_column(String(255), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False)


class FirstExamExplanationImage(Base):
    __tablename__ = "first_exam_explanation_images"
    __table_args__ = (
        UniqueConstraint("question_id", "image_path", name="uq_first_explanation_image_path"),
        UniqueConstraint("question_id", "display_order", name="uq_first_explanation_image_order"),
        CheckConstraint("display_order BETWEEN 0 AND 19", name="ck_first_explanation_image_order"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(
        ForeignKey("first_exam_questions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    image_path: Mapped[str] = mapped_column(String(255), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False)


class FirstExamAnswerLog(Base):
    """一次試験の解答履歴。"""

    __tablename__ = "first_exam_answer_logs"
    __table_args__ = (
        CheckConstraint(
            "selected_choice BETWEEN 1 AND 4",
            name="ck_first_exam_answer_logs_selected_choice",
        ),
        Index("ix_first_exam_answer_logs_user_id_answered_at", "user_id", "answered_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False
    )
    question_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("first_exam_questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    selected_choice: Mapped[int] = mapped_column(Integer, nullable=False)
    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False)
    answered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    question: Mapped["FirstExamQuestion"] = relationship(
        "FirstExamQuestion", back_populates="answer_logs"
    )
