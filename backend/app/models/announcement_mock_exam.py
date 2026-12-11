"""お知らせから案内する複数の模擬試験と表示順。"""

from sqlalchemy import ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AnnouncementMockExam(Base):
    __tablename__ = "announcement_mock_exams"
    announcement_id: Mapped[int] = mapped_column(
        ForeignKey("announcements.announcement_id", ondelete="CASCADE"), primary_key=True
    )
    mock_exam_id: Mapped[int] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="RESTRICT"), primary_key=True
    )
    order_num: Mapped[int] = mapped_column(Integer)
