from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Explanation(Base):
    """空欄の解説。

    更新するときは上書きせず、新しい行を追加して履歴を残す。
    空欄ごとに updated_at が一番新しい行を「今の解説」として表示する。
    """

    __tablename__ = "explanations"
    __table_args__ = (
        # 空欄ごとの最新の解説を速く取り出すため
        Index("ix_explanations_blank_id_updated_at", "blank_id", "updated_at"),
    )

    explanation_id: Mapped[int] = mapped_column(primary_key=True)
    # 履歴を残すので一意にしない
    blank_id: Mapped[int] = mapped_column(ForeignKey("blanks.blank_id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    # 更新者を消しても解説はほかの人に役立つので残し、更新者だけ空にする
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.user_id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
