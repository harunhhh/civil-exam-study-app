"""相互採点（F34）の入出力スキーマ。

模擬試験の短文記述・経験記述を1人の採点者が判定し、答えた本人に返す。
"""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, field_validator

Comment = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


class PeerReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # 短文記述（answer_logs）または経験記述（experience_answers）のいずれか一方
    answer_log_id: int | None = Field(default=None, ge=1)
    experience_answer_id: int | None = Field(default=None, ge=1)
    mock_exam_id: int | None = Field(default=None, ge=1)
    is_correct: bool
    comment: Comment | None = None
    check_version: bool = False
    expected_reviewed_at: datetime | None = None

    @field_validator("expected_reviewed_at")
    @classmethod
    def aware_review_time(cls, value):
        if value is not None and value.utcoffset() is None:
            raise ValueError("採点日時にはタイムゾーンが必要です。")
        return value


class BatchPeerReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reviews: list[PeerReviewInput] = Field(min_length=1)


class KeyPointItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    key_point_id: int
    point: str


class PeerReviewItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    peer_review_id: int | None = None
    kind: Literal["short_answer", "experience"]
    answer_log_id: int | None = None
    experience_answer_id: int | None = None
    mock_exam_id: int | None = None
    mock_exam_title: str
    grade: str
    learner_user_id: int | None = None
    learner_name: str | None = None
    can_review: bool = True
    # 問題の出題情報（例: "2020年 問題1 空欄A"、経験記述のタイトルなど）
    question_title: str
    question_text: str | None = None
    question_images: list[dict] = Field(default_factory=list)
    field_name: str | None = None
    # 学習者が書いた答え（短文記述は文字列、経験記述は設問ごとのリスト）
    learner_answer: str | list[dict]
    # 模範解答
    model_answer: str | None = None
    explanation: str | None = None
    # 採点のポイント
    key_points: list[str] = Field(default_factory=list)
    # 現在の判定状況（未判定なら None）
    is_correct: bool | None = None
    comment: str | None = None
    reviewed_at: datetime | None = None
    answered_at: datetime


class LearnerReviewTotal(BaseModel):
    """回答者ごとの件数（表示中のページではなく、条件に合うすべての件数）。"""

    model_config = ConfigDict(extra="forbid")
    learner_user_id: int
    learner_name: str
    total: int
    pending_count: int


class PeerReviewPage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[PeerReviewItem]
    total: int
    pending_count: int
    page: int
    per_page: int
    learner_totals: list[LearnerReviewTotal] = []


class PendingReviewCount(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pending_count: int


class DeliverySeenEntry(BaseModel):
    kind: Literal["peer", "question"]
    id: int = Field(gt=0)
    expected_reviewed_at: AwareDatetime


class DeliverySeenInput(BaseModel):
    items: list[DeliverySeenEntry] = Field(min_length=1)
