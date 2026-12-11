from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.schemas.peer_reviews import PeerReviewInput


class QuestionFeedbackInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    attempt_id: str = Field(min_length=1, max_length=36)
    unit_index: int = Field(ge=0)
    comment: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] | None = None
    expected_reviewed_at: datetime | None = None
    grades: list[PeerReviewInput] = Field(default_factory=list)

    @field_validator("expected_reviewed_at")
    @classmethod
    def aware_time(cls, value):
        if value is not None and value.utcoffset() is None:
            raise ValueError("採点日時にはタイムゾーンが必要です。")
        return value


class QuestionFeedbackBatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[QuestionFeedbackInput] = Field(min_length=1)
