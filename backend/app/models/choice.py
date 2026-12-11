from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Choice(Base):
    """空欄の選択肢。行がない空欄は記入式として扱う。"""

    __tablename__ = "choices"

    choice_id: Mapped[int] = mapped_column(primary_key=True)
    blank_id: Mapped[int] = mapped_column(
        ForeignKey("blanks.blank_id", ondelete="CASCADE"), index=True
    )
    # 並び順は持たない。出題のたびにサーバー側で入れ替えるため（F05）
    text: Mapped[str] = mapped_column(String(255))
