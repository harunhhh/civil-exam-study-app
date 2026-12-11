from sqlalchemy import Boolean, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SubQuestion(Base):
    """小問。大問の中の ⑴ ⑵ ⑶ … の文。

    小問の文と、その小問の空欄を並べて見せるために分ける（解答は大問ごとにまとめて表示する）。
    空欄の記号（イ・ロ…）は大問の中で通し番号なので、空欄は大問にも属する。
    """

    __tablename__ = "sub_questions"
    __table_args__ = (
        UniqueConstraint("question_id", "number", name="uq_sub_questions_question_id_number"),
    )

    sub_question_id: Mapped[int] = mapped_column(primary_key=True)
    # 大問がなければ小問に意味がないので、大問と一緒に消す
    question_id: Mapped[int] = mapped_column(
        ForeignKey("questions.question_id", ondelete="CASCADE")
    )
    # 小問の番号（⑴ なら 1）
    number: Mapped[int]
    # 小問の文。空欄の場所は {{イ}} の形で書く
    text: Mapped[str] = mapped_column(Text)

    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
