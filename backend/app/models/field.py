from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Field(Base):
    """出題の分野。最初は開発チームが登録し、その後は管理者が A03 から変更する（F17）。"""

    __tablename__ = "fields"

    field_id: Mapped[int] = mapped_column(primary_key=True)
    # 表記の揺れで同じ分野が2つできないよう一意にする
    name: Mapped[str] = mapped_column(String(50), unique=True)
    # プルダウンの並び順。小さいほど上
    display_order: Mapped[int]
