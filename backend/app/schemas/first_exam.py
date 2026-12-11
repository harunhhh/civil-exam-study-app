"""一次試験（4択問題）のスキーマ定義。"""

from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class FirstExamQuestionBase(BaseModel):
    grade: Literal[1, 2]
    year: int = Field(ge=2000, le=2100)
    period: str | None = Field(default=None, max_length=16)
    number: int = Field(ge=1, le=200)
    exam_section: str | None = Field(default=None, max_length=32)
    field_id: int | None = None
    subfield_id: int | None = None
    text: str = Field(default="", max_length=100000)
    choice_1: str = Field(default="", max_length=1000)
    choice_2: str = Field(default="", max_length=1000)
    choice_3: str = Field(default="", max_length=1000)
    choice_4: str = Field(default="", max_length=1000)
    correct_choice: Literal[1, 2, 3, 4]
    alt_choices: str | None = Field(default=None, max_length=50)
    explanation: str | None = None
    image_file: str | None = Field(default=None, max_length=255)
    image_files: list[str] | None = Field(default=None, max_length=20)
    explanation_images: list[str] | None = Field(default=None, max_length=20)
    choice_images: (
        dict[Annotated[int, Field(ge=1, le=4)], Annotated[list[str], Field(max_length=20)]] | None
    ) = Field(default=None, max_length=4)

    @model_validator(mode="after")
    def validate_text_or_images(self) -> "FirstExamQuestionBase":
        has_text = bool(self.text and self.text.strip())
        has_images = bool(
            self.image_file
            or (self.image_files and len(self.image_files) > 0)
            or (self.choice_images and any(len(imgs) > 0 for imgs in self.choice_images.values()))
        )
        if not has_text and not has_images:
            raise ValueError("問題文を入力するか、画像を追加してください。")
        return self


class FirstExamQuestionCreate(FirstExamQuestionBase):
    pass


class FirstExamQuestionUpdate(FirstExamQuestionBase):
    expected_updated_at: datetime | None = None


class FirstExamQuestionResponse(FirstExamQuestionBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None = None
    image_files: list[str] = Field(default_factory=list)
    choice_images: dict[int, list[str]] = Field(default_factory=dict)
    explanation_images: list[str] = Field(default_factory=list)

    @field_validator("created_at", "updated_at", "deleted_at")
    @classmethod
    def as_utc(cls, value: datetime | None) -> datetime | None:
        """SQLite から読むと時差が落ちるので、UTC を付けて返す（+00:00 付きにする）。"""
        if value is None:
            return None
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


class FirstExamQuestionListResponse(BaseModel):
    items: list[FirstExamQuestionResponse]
    total: int


class FirstExamCsvPreviewItem(BaseModel):
    row_number: int
    grade: int
    year: int
    period: str | None = None
    number: int
    exam_section: str | None = None
    field_name: str | None = None
    subfield_name: str | None = None
    text: str
    choice_1: str
    choice_2: str
    choice_3: str
    choice_4: str
    correct_choice: int
    alt_choices: str | None = None
    explanation: str | None = None
    image_file: str | None = None
    is_valid: bool = True
    errors: list[str] = Field(default_factory=list)


class FirstExamCsvPreviewResponse(BaseModel):
    total_rows: int
    valid_rows: int
    invalid_rows: int
    items: list[FirstExamCsvPreviewItem]
    errors: list[str] = Field(default_factory=list)
