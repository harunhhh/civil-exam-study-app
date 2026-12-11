from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PeerReview(Base):
    """相互採点の判定（F34）。

    模擬試験の短文記述または経験記述を1人が採点。1つの答えに判定は1つ。
    """

    __tablename__ = "peer_reviews"
    __table_args__ = (
        UniqueConstraint("answer_log_id", name="uq_peer_reviews_answer_log"),
        UniqueConstraint("experience_answer_id", name="uq_peer_reviews_experience_answer"),
    )

    peer_review_id: Mapped[int] = mapped_column(primary_key=True)
    # 短文記述（answer_logs）に対する判定の場合
    answer_log_id: Mapped[int | None] = mapped_column(
        ForeignKey("answer_logs.answer_log_id", ondelete="CASCADE"), nullable=True
    )
    # 経験記述（experience_answers）に対する判定の場合
    experience_answer_id: Mapped[int | None] = mapped_column(
        ForeignKey("experience_answers.experience_answer_id", ondelete="CASCADE"), nullable=True
    )
    mock_exam_id: Mapped[int | None] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="CASCADE"), nullable=True
    )
    # 判定した人（採点者1人）
    reviewer_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    is_correct: Mapped[bool] = mapped_column(Boolean)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    question_feedback_id: Mapped[int | None] = mapped_column(
        ForeignKey("mock_question_feedback.feedback_id", ondelete="SET NULL")
    )
    feedback_seen_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
