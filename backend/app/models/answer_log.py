from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AnswerLog(Base):
    """解答履歴。1回答えるごとに1行。正答率はここから集計し、別に保存しない。"""

    __tablename__ = "answer_logs"
    # 進捗・成績・学習期間の集計は「利用者 × 解答日時」で絞る
    __table_args__ = (Index("ix_answer_logs_user_id_answered_at", "user_id", "answered_at"),)

    answer_log_id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.user_id", ondelete="CASCADE"))
    blank_id: Mapped[int] = mapped_column(
        ForeignKey("blanks.blank_id", ondelete="CASCADE"), index=True
    )
    # 無解答は空文字 "" で記録する（不正解として残す）
    # 記述（short_answer）の答えは長くなるので、長さを決めない
    answer: Mapped[str] = mapped_column(Text)
    # 計算で出さずに保存する。後から正答を直しても、そのときの判定結果を変えないため
    # 模擬試験の記述問題（短文・経験）など相互採点待ちの場合は None (F34)
    is_correct: Mapped[bool | None] = mapped_column(nullable=True)
    answered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # 模擬試験の中で答えたときだけ、その模擬試験（F34）。ふだんの演習では空。
    # 相互採点の採点者は、この模擬試験と答えた人から決める。模擬試験を消しても答えは残す
    mock_exam_id: Mapped[int | None] = mapped_column(
        ForeignKey("mock_exams.mock_exam_id", ondelete="SET NULL"), nullable=True, index=True
    )
