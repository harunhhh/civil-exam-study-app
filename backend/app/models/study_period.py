"""学習期間（17）。「学習中」にした日から外した日までを、どの試験のための学習かと一緒に残す。

学習中は「受ける試験が決まっていて、学習している（する予定の）人」の印なので、
1 つの期間の途中で学習中でなくなることはない。外してまた学習中にしたら新しい期間になる。
"""

from datetime import date, datetime
from typing import ClassVar

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class StudyPeriod(Base):
    __tablename__ = "study_periods"
    __table_args__ = (
        CheckConstraint("ended_at IS NULL OR ended_at > started_at", name="period_order"),
    )

    period_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.user_id", ondelete="CASCADE"), index=True
    )
    # どの試験のための学習か。試験日を消しても期間（と集計）は残すので SET NULL にし、
    # 名前と日付を写しておく。まだ試験を選んでいないときは空。
    exam_date_id: Mapped[int | None] = mapped_column(
        ForeignKey("exam_dates.exam_date_id", ondelete="SET NULL"), nullable=True, index=True
    )
    exam_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    exam_day: Mapped[date | None] = mapped_column(Date, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # 空なら、まだ学習中（期間が続いている）
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # 管理者が直すとき、ほかの人が先に直していたら 409 にする
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    __mapper_args__: ClassVar[dict] = {"version_id_col": version, "version_id_generator": False}


class StudyPeriodChange(Base):
    """期間の変更の記録。期間の行は上書きし、前と後の値をここに残す。"""

    __tablename__ = "study_period_changes"

    change_id: Mapped[int] = mapped_column(primary_key=True)
    period_id: Mapped[int] = mapped_column(
        ForeignKey("study_periods.period_id", ondelete="CASCADE"), index=True
    )
    # 変えた人。ユーザを完全に消しても記録は残す
    changed_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # start（期間を始めた）・end（終えた）・started_at・ended_at・exam（直した項目）
    field: Mapped[str] = mapped_column(String(20))
    old_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    new_value: Mapped[str | None] = mapped_column(Text, nullable=True)
