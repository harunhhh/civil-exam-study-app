from sqlalchemy import ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class KeyPoint(Base):
    """記述（short_answer）の採点のポイント。1つの空欄（模範解答）に複数あり、並び順で見せる。

    短文採点のお試し（F15）の採点基準（criteria）の「意味」に使える形で持つ。
    """

    __tablename__ = "key_points"
    __table_args__ = (
        UniqueConstraint("blank_id", "display_order", name="uq_key_points_blank_id_display_order"),
    )

    key_point_id: Mapped[int] = mapped_column(primary_key=True)
    # 空欄（模範解答）を消したら、そのポイントも一緒に消す
    blank_id: Mapped[int] = mapped_column(ForeignKey("blanks.blank_id", ondelete="CASCADE"))
    # 表示の順。1 から
    display_order: Mapped[int]
    text: Mapped[str] = mapped_column(Text)
