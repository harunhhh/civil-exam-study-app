"""学習の開始・保存・再開。進捗や得点をクライアントから直接指定させない。"""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.answers import BlankResult
from app.schemas.quiz import QuizQuestion, Year


class LearningStart(BaseModel):
    model_config = ConfigDict(extra="forbid")

    grade: Literal[1, 2]
    mode: Literal["field", "year", "wrong", "random"]
    field: str | None = Field(default=None, min_length=1, max_length=255)
    # 分野の中の小分類で絞るとき（field と一緒に使う）
    subfieldId: int | None = Field(default=None, ge=1)
    year: int | None = Field(default=None, ge=2008)
    years: list[Year] = Field(default_factory=list, max_length=100)
    # null は既存画面の「すべて」。Infinity をJSONに保存しない。
    count: int | None = Field(default=10, ge=1, le=2500)
    questionType: Literal["fill_in", "short_answer", "choice"] | None = None
    examType: Literal["first", "second"] | None = None
    period: Literal["A", "B", "前期", "後期"] | None = None

    @model_validator(mode="after")
    def required_condition(self):
        if self.period is not None:
            allowed = {"A", "B"} if self.grade == 1 else {"前期", "後期"}
            if self.examType != "first" or self.period not in allowed:
                raise ValueError("級・試験種別に対応する問題区分を選んでください。")
        if self.mode == "field" and (not self.field or not self.field.strip()):
            raise ValueError("分野を選んでください。")
        if self.mode == "year" and self.year is None and not self.years:
            raise ValueError("年度を選んでください。")
        return self


class LearningCommand(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: int = Field(ge=1)
    operation_id: UUID
    index: int = Field(ge=0)
    action: Literal["draft", "answer", "reveal", "judge", "next", "skip"]
    answers: dict[int, str] = Field(default_factory=dict, max_length=100)
    self_judged: bool | None = None

    @model_validator(mode="after")
    def valid_values(self):
        if any(key <= 0 or len(value) > 255 for key, value in self.answers.items()):
            raise ValueError("回答の形式が正しくありません。")
        if (self.action == "judge") != (self.self_judged is not None):
            raise ValueError("自己採点の正誤を指定してください。")
        return self


class LearningScore(BaseModel):
    correct: int
    answered: int


class LearningReview(BaseModel):
    answers: dict[int, str] = Field(default_factory=dict)
    results: list[BlankResult] = Field(default_factory=list)


class LearningState(BaseModel):
    start: LearningStart
    questions: list[QuizQuestion]
    index: int = 0
    answers: dict[int, str] = Field(default_factory=dict)
    results: list[BlankResult] | None = None
    reference: list[BlankResult] | None = None
    score: LearningScore = Field(default_factory=lambda: LearningScore(correct=0, answered=0))
    completed: bool = False
    # 変更・削除された出題単位は、再開後も飛ばせるよう明示する。
    unavailable: list[int] = Field(default_factory=list)
    review: dict[int, LearningReview] = Field(default_factory=dict)


class LearningResponse(LearningState):
    session_id: str
    version: int
    # 最後に保存した日時。ホームの「前回の続き」で、いつの続きかを示す。
    updated_at: datetime | None = None
