from sqlalchemy import Boolean, CheckConstraint, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Blank(Base):
    """問題文の空欄（イ、ロ…）。正答・選択肢・別解・解説・解答は空欄ごとに持つ。"""

    __tablename__ = "blanks"
    __table_args__ = (
        # 1つの問題に同じ記号の空欄を2つ作らないようにする
        UniqueConstraint("question_id", "label", name="uq_blanks_question_id_label"),
        CheckConstraint("answer_count IS NULL OR answer_count > 0", name="answer_count"),
    )

    blank_id: Mapped[int] = mapped_column(primary_key=True)
    # 問題がなければ空欄に意味がないので、問題と一緒に消す
    question_id: Mapped[int] = mapped_column(
        ForeignKey("questions.question_id", ondelete="CASCADE")
    )
    # どの小問の空欄か。小問に分けていない問題では空。
    # 小問を消したら、その小問の空欄も消す
    sub_question_id: Mapped[int | None] = mapped_column(
        ForeignKey("sub_questions.sub_question_id", ondelete="CASCADE"), index=True
    )
    # 問題文の {{イ}} と対応する記号。大問の中で通し番号なので、一意制約は大問ごと
    label: Mapped[str] = mapped_column(String(10))
    # 正答。記述（short_answer）では模範解答で、表の形（【表】…）のものは数百文字になる
    correct_answer: Mapped[str] = mapped_column(Text)
    # 記述で答える数（「2つ記述しなさい」なら 2）。穴埋め・誤りを正すでは空
    answer_count: Mapped[int | None]

    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
