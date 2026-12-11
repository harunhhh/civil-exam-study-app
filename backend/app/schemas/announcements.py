from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.schemas.mock_exam_reviewers import ReviewerAssignment

PositiveId = Annotated[int, Field(gt=0, le=2**63 - 1)]


class AnnouncementPeriodInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    starts_at: datetime | None = None
    expires_at: datetime | None = None

    @model_validator(mode="after")
    def valid_period(self):
        for value in (self.starts_at, self.expires_at):
            if value is not None and value.utcoffset() is None:
                raise ValueError("表示期間にはタイムゾーンを指定してください。")
        if self.starts_at and self.expires_at and self.expires_at <= self.starts_at:
            raise ValueError("表示終了は表示開始より後にしてください。")
        # SQLiteは時差を保持しないため、保存前にUTCへそろえる。
        if self.starts_at is not None:
            self.starts_at = self.starts_at.astimezone(UTC)
        if self.expires_at is not None:
            self.expires_at = self.expires_at.astimezone(UTC)
        return self


class AnnouncementVersionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int = Field(gt=0)


class AnnouncementQuestionSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_id: PositiveId
    sub_question_ids: list[PositiveId] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_ids(self):
        if len(self.sub_question_ids) != len(set(self.sub_question_ids)):
            raise ValueError("小問を重複して指定できません。")
        return self


class AnnouncementInput(AnnouncementPeriodInput):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]
    target_audience: Literal["learners", "all"] = "learners"
    mock_exam_id: PositiveId | None = None
    mock_exam_ids: list[PositiveId] = Field(default_factory=list)
    question_ids: list[PositiveId] = Field(default_factory=list)
    question_selections: list[AnnouncementQuestionSelection] = Field(default_factory=list)
    first_exam_question_ids: list[PositiveId] = Field(default_factory=list)
    reviewer_assignments: list[ReviewerAssignment] | None = Field(default=None, max_length=500)
    expires_at: datetime | None = None

    @model_validator(mode="after")
    def valid_input(self):
        if self.reviewer_assignments is not None and len(
            {item.examinee_user_id for item in self.reviewer_assignments}
        ) != len(self.reviewer_assignments):
            raise ValueError("同じ回答者の採点者を重複して指定できません。")
        parents = [selection.question_id for selection in self.question_selections]
        if len(parents) != len(set(parents)) or not set(parents) <= set(self.question_ids):
            raise ValueError("小問の親問題を重複なくリンクしてください。")
        if (
            self.mock_exam_id is not None
            and self.mock_exam_ids
            and self.mock_exam_ids[0] != self.mock_exam_id
        ):
            raise ValueError("模擬試験の指定が一致しません。")
        if not self.mock_exam_ids and self.mock_exam_id is not None:
            self.mock_exam_ids = [self.mock_exam_id]
        if len(self.mock_exam_ids) != len(set(self.mock_exam_ids)):
            raise ValueError("模擬試験を重複して指定できません。")
        self.mock_exam_id = self.mock_exam_ids[0] if self.mock_exam_ids else None
        if self.mock_exam_ids and (self.question_ids or self.first_exam_question_ids):
            raise ValueError("通常の問題と模擬試験は同時にリンクできません。")
        if self.question_ids and self.first_exam_question_ids:
            raise ValueError("1次試験と2次試験の問題は同時にリンクできません。")
        if len(set(self.question_ids)) != len(self.question_ids):
            raise ValueError("問題を重複して指定できません。")
        if len(set(self.first_exam_question_ids)) != len(self.first_exam_question_ids):
            raise ValueError("問題を重複して指定できません。")
        if self.expires_at and self.expires_at.utcoffset() is None:
            raise ValueError("表示期限にはタイムゾーンを指定してください。")
        return self


class AnnouncementUpdate(AnnouncementInput):
    version: int = Field(gt=0)


class AnnouncementCheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    checked: bool


class AnnouncementCompletionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: UUID
