from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ExperienceFormat(Base):
    """経験記述のフォーマット（F35）。名前、級、設問と書く欄の構成、学習者に出すか（管理者が指定）。"""

    __tablename__ = "experience_formats"

    experience_format_id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(100))
    # 級: "1" または "2"
    grade: Mapped[str] = mapped_column(String(10))
    # 設問と書く欄の構成（JSON形式など）
    prompt_config: Mapped[str] = mapped_column(Text)
    # 学習者に出すか（管理者が指定）
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
