from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Report(Base):
    """問題の誤りの報告（F14）。"""

    __tablename__ = "reports"
    __table_args__ = (
        # API の ?status=open と値をそろえる
        CheckConstraint("status IN ('open', 'resolved')", name="status"),
    )

    report_id: Mapped[int] = mapped_column(primary_key=True)
    # 報告者を消しても、報告の内容は対応が必要なので残す
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"), index=True
    )
    question_id: Mapped[int | None] = mapped_column(
        ForeignKey("questions.question_id", ondelete="CASCADE"), nullable=True, index=True
    )
    first_exam_question_id: Mapped[int | None] = mapped_column(
        ForeignKey("first_exam_questions.id", ondelete="CASCADE"), nullable=True, index=True
    )
    content: Mapped[str] = mapped_column(Text)
    # 初期値は DB 側に持たせる。Python 側の default だと、SQL で直接入れたときに効かないため
    status: Mapped[str] = mapped_column(String(20), server_default="open")
    reported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
