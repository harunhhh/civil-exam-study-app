from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class QuestionMark(Base):
    """空欄ごとの目印。誤答履歴は変更せず、確認済みの誤答IDだけを保存する。"""

    __tablename__ = "question_marks"
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    blank_id: Mapped[int] = mapped_column(
        ForeignKey("blanks.blank_id", ondelete="CASCADE"), primary_key=True
    )
    manual: Mapped[bool] = mapped_column(default=False, server_default="0")
    dismissed_wrong_log_id: Mapped[int] = mapped_column(default=0, server_default="0")
