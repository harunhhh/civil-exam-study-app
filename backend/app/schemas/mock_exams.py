from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

PositiveId = Annotated[int, Field(gt=0, le=2**63 - 1)]
Minutes = Annotated[int, Field(ge=1, le=480)]


class MockExamItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_id: PositiveId | None = None
    first_exam_question_id: PositiveId | None = None
    sub_question_number: Annotated[int, Field(ge=1, le=50)] | None = None
    experience_format_id: PositiveId | None = None

    @model_validator(mode="after")
    def one_source(self):
        if (
            sum(
                value is not None
                for value in (
                    self.question_id,
                    self.first_exam_question_id,
                    self.experience_format_id,
                )
            )
            != 1
        ):
            raise ValueError("既存問題か経験記述フォーマットのいずれか1つを指定してください。")
        if self.sub_question_number is not None and self.question_id is None:
            raise ValueError("小問番号は既存問題を選んだ場合だけ指定できます。")
        return self


class MockExamSectionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    key: Literal["main", "morning", "afternoon"]
    time_limit_minutes: Minutes
    items: list[MockExamItemInput | None] = Field(default_factory=list)


class MockExamInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    grade: Literal["1", "2"]
    time_limit_minutes: Annotated[int, Field(ge=1, le=960)]
    exam_stage: Literal["1", "2"] = "2"
    grading_mode: Literal["peer", "individual"] = "peer"
    sections: list[MockExamSectionInput] | None = Field(default=None, min_length=1, max_length=2)
    question_ids: list[PositiveId] = Field(default_factory=list)
    reviewer_user_id: PositiveId | None = None
    is_published: bool = False
    expected_updated_at: datetime | None = None

    @model_validator(mode="after")
    def valid_input(self):
        if len(self.question_ids) != len(set(self.question_ids)):
            raise ValueError("同じ大問は重複して指定できません。")
        if self.expected_updated_at and self.expected_updated_at.utcoffset() is None:
            raise ValueError("更新日時にタイムゾーンが必要です。")
        if self.sections is not None:
            keys = [section.key for section in self.sections]
            expected = (
                {"morning", "afternoon"}
                if self.grade == "1" and self.exam_stage == "1"
                else {"main"}
            )
            if len(keys) != len(set(keys)) or not set(keys) <= expected:
                raise ValueError("級・試験区分に合う部を重複なく指定してください。")
            all_items = [
                item for section in self.sections for item in section.items if item is not None
            ]
            sources = [
                (
                    item.question_id,
                    item.experience_format_id,
                    item.sub_question_number,
                    item.first_exam_question_id,
                )
                for item in all_items
            ]
            if len(sources) != len(set(sources)):
                raise ValueError("同じ問題は重複して指定できません。")
            scopes = {}
            for item in all_items:
                if item.question_id:
                    previous = scopes.setdefault(item.question_id, [])
                    if previous and (None in previous or item.sub_question_number is None):
                        raise ValueError("大問全体とその小問を重複して選択できません。")
                    previous.append(item.sub_question_number)
            self.question_ids = list(
                dict.fromkeys(item.question_id for item in all_items if item.question_id)
            )
            self.time_limit_minutes = sum(section.time_limit_minutes for section in self.sections)
            if self.exam_stage == "1" and any(item.experience_format_id for item in all_items):
                raise ValueError("1次試験には経験記述を指定できません。")
            if any(
                (self.exam_stage == "1") != (item.first_exam_question_id is not None)
                for item in all_items
            ):
                raise ValueError("1次は一次問題、2次は既存の二次問題・経験記述から選んでください。")
            if self.is_published and any(
                not section.items or any(item is None for item in section.items)
                for section in self.sections
            ):
                raise ValueError("公開には各部の問題を指定してください。")
        elif self.time_limit_minutes > 480:
            raise ValueError("試験時間は1〜480分で指定してください。")
        elif self.exam_stage == "1":
            raise ValueError("1次試験は部ごとの設定を指定してください。")
        has_items = bool(self.question_ids) or bool(
            self.sections and any(s.items for s in self.sections)
        )
        if self.is_published and (
            not has_items
            or (
                self.exam_stage == "2"
                and self.grading_mode == "peer"
                and self.reviewer_user_id is None
            )
        ):
            raise ValueError("公開には問題と、2次試験では既定の採点者1人を指定してください。")
        return self


class PublicationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_published: bool
    expected_updated_at: datetime

    @model_validator(mode="after")
    def aware(self):
        if self.expected_updated_at.utcoffset() is None:
            raise ValueError("更新日時にタイムゾーンが必要です。")
        return self
