"""集計単位を明示する。既存の応答項目と計算方式は維持する。"""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_serializer

FeedbackComment = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


class AdminWrittenFeedbackInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    answer_log_id: int | None = Field(default=None, ge=1)
    experience_answer_id: int | None = Field(default=None, ge=1)
    is_correct: bool
    comment: FeedbackComment | None = None
    expected_reviewed_at: datetime | None = None


class FieldProgress(BaseModel):
    model_config = ConfigDict(extra="allow")
    # 分野が決まっていない問題は「未分類」の行にまとめ、field_id は null にする
    field_id: int | None
    field: str
    answered_count: int = Field(description="空欄ごとの累計解答回数。再解答と未回答も含む。")
    correct_count: int = Field(description="空欄ごとの累計正答回数。")
    question_count: int = Field(
        description="解答履歴がある問題の数。同じ問題への再解答は重複して数えない。"
    )
    accuracy: float = Field(
        description="空欄の正答率（%）。累計正答回数÷累計解答回数×100。解答なしは0。"
    )


class LearningProgress(BaseModel):
    model_config = ConfigDict(extra="allow")
    fields: list[FieldProgress]
    answered_count: int = Field(
        description="全分野の空欄ごとの累計解答回数。再解答と未回答も含む。"
    )
    correct_count: int = Field(description="全分野の空欄ごとの累計正答回数。")
    question_count: int = Field(description="解いた問題数（重複なし）。空欄数や解答回数ではない。")
    accuracy: float = Field(
        description="空欄の正答率（%）。分野別正答率の単純平均ではなく、全解答から算出する。"
    )
    last_answered_at: datetime | None

    @field_serializer("last_answered_at")
    def serialize_last_answered_at(self, value):
        # FastAPIの従来の+00:00表記を保ち、応答スキーマの追加だけにする。
        return value.isoformat() if value is not None else None


class AnswerHistory(BaseModel):
    model_config = ConfigDict(extra="allow")
    user_id: int
    name: str
    progress: LearningProgress
    items: list[dict]
    total: int = Field(description="空欄単位の履歴件数。問題数ではない。")
    page: int
    per_page: int

    @field_serializer("items")
    def serialize_items(self, items):
        return [
            {
                key: value.isoformat() if isinstance(value, datetime) else value
                for key, value in item.items()
            }
            for item in items
        ]
