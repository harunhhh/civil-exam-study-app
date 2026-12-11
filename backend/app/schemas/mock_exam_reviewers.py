"""模擬試験で、答えた人ごとの採点者を決める（F34）入力。"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ReviewerAssignment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    examinee_user_id: int = Field(ge=1)
    # 空にすると割り当てを外し、模擬試験の採点者が採点する
    reviewer_user_id: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def not_self(self):
        if self.reviewer_user_id == self.examinee_user_id:
            raise ValueError("自分の答えの採点者にはできません。")
        return self


class ReviewerAssignmentsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_updated_at: datetime | None = None
    is_published: bool | None = None
    admin_fallback: bool = False
    grading_mode: Literal["peer", "individual"] | None = None
    assignments: list[ReviewerAssignment] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def unique_examinees(self):
        if self.expected_updated_at and self.expected_updated_at.utcoffset() is None:
            raise ValueError("更新日時にタイムゾーンが必要です。")
        if len({item.examinee_user_id for item in self.assignments}) != len(self.assignments):
            raise ValueError("同じ人を2回指定できません。")
        return self
