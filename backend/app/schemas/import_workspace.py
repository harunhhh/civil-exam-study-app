from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.schemas.questions import QuestionInput


class Attachment(BaseModel):
    position: int | None = Field(default=None, ge=0, le=399)
    purpose: Literal["explanation", "alternative"] = "explanation"
    model_config = ConfigDict(extra="forbid")
    sub_question_number: int | None = Field(default=None, gt=0, le=50)
    file_index: int = Field(ge=0, le=39)
    # null: 問題の図。それ以外: 対応する解答・解説の空欄記号。
    target_label: Annotated[str, StringConstraints(min_length=1, max_length=10)] | None = None


class RegisterCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: QuestionInput
    replace_images: bool = False
    expected_id: int | None = Field(default=None, gt=0)
    explanations: dict[str, Annotated[str, Field(max_length=100000)]] = Field(
        default_factory=dict, max_length=100
    )
    attachments: list[Attachment] = Field(default_factory=list, max_length=400)

    @model_validator(mode="after")
    def valid_targets(self):
        labels = {blank.label for blank in self.question.blanks}
        if not self.explanations.keys() <= labels:
            raise ValueError("解説の空欄記号が問題と一致しません。")
        bindings = [
            (item.file_index, item.target_label, item.sub_question_number, item.purpose)
            for item in self.attachments
        ]
        if len(bindings) != len(set(bindings)):
            raise ValueError("同じ画像を同じ追加先に重複指定できません。")
        if any(label is not None and label not in labels for _, label, _, _ in bindings):
            raise ValueError("図の追加先の空欄が問題と一致しません。")
        if any(
            item.target_label is None and item.purpose != "explanation" for item in self.attachments
        ):
            raise ValueError("別解画像の解答記号を指定してください。")
        numbers = {sub.number for sub in self.question.sub_questions or []}
        if any(
            item.sub_question_number is not None
            and (item.target_label is not None or item.sub_question_number not in numbers)
            for item in self.attachments
        ):
            raise ValueError("画像の小問番号と追加先を確認してください。")
        return self


class CsvSource(BaseModel):
    model_config = ConfigDict(extra="forbid")
    questions: list[dict[str, str]] = Field(default_factory=list, max_length=51)
    answers: dict[str, dict[str, str]] = Field(default_factory=dict, max_length=100)


class CsvExportCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: QuestionInput
    explanations: dict[str, Annotated[str, Field(max_length=100000)]] = Field(
        default_factory=dict, max_length=100
    )
    csv_source: CsvSource | None = None


class CsvExportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    candidates: list[CsvExportCandidate] = Field(min_length=1, max_length=500)
