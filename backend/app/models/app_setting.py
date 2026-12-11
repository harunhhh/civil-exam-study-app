from datetime import datetime

from sqlalchemy import DateTime, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AppSetting(Base):
    """アプリ全体の設定（模擬試験の既定の時間など。1行で保持）（F31）。"""

    __tablename__ = "app_settings"

    setting_id: Mapped[int] = mapped_column(primary_key=True, default=1)
    mock_exam_default_time_limit_minutes: Mapped[int] = mapped_column(
        Integer, default=60, server_default="60"
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
