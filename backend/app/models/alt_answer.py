from sqlalchemy import ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AltAnswer(Base):
    """空欄の別解。記入式の採点で、正答と同じく正解にする書き方。"""

    __tablename__ = "alt_answers"

    alt_answer_id: Mapped[int] = mapped_column(primary_key=True)
    blank_id: Mapped[int] = mapped_column(
        ForeignKey("blanks.blank_id", ondelete="CASCADE"), index=True
    )
    # 記述（short_answer）では、もう1つの解答例の全文が入るので長さを決めない
    text: Mapped[str] = mapped_column(Text)
