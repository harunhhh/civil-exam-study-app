"""出題条件・出題結果（受験者向け）に使うAPIスキーマ。

重要: 解答前の公開スキーマに correct_answer / alt_answers を追加しない。
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Year = Annotated[int, Field(ge=2008)]
ExamType = Literal["first", "second"]
# 経験記述は正解が一つに決まらず、このアプリの出題・採点対象外
QuestionType = Literal["fill_in", "short_answer", "correction", "choice"]


class QuizRequest(BaseModel):
    """級は必須、年度・分野の空リストは「全件指定」を表す。"""

    model_config = ConfigDict(extra="forbid")

    grade: Literal[1, 2]
    years: list[Year] = Field(default_factory=list, max_length=100)
    fields: list[str] = Field(default_factory=list, max_length=100)
    mode: Literal["random", "wrong_only", "mock_exam", "year_order"] = "random"
    count: int = Field(
        default=10,
        ge=1,
        le=50,
        description="抽選モードの出題数。year_orderはcountで打ち切らず、条件に合う全大問を年度・期・番号順で返す。",
    )
    exam_type: ExamType = "second"
    period: str | None = Field(default=None, max_length=20)
    # 以下は省略できる（今の画面は送らない）。空リストは「絞り込まない」を表す
    subfield_ids: list[int] = Field(default_factory=list, max_length=200)
    question_types: list[QuestionType] = Field(default_factory=list, max_length=4)

    @field_validator("fields")
    @classmethod
    def normalize_fields(cls, value: list[str]) -> list[str]:
        """選択した分野名の前後の空白を除き、空欄指定を拒否する。"""
        result = [v.strip() for v in value]
        if any(not v for v in result):
            raise ValueError("分野名は空欄にできません。")
        return result


class QuizBlank(BaseModel):
    blank_id: int
    label: str
    choices: list[str] | None
    # どの小問の空欄か（⑴ なら 1）。小問に分けていない問題では null
    sub_question_number: int | None = None
    choice_images: dict[str, list["QuizImage"]] = Field(default_factory=dict)


class QuizSubQuestion(BaseModel):
    """小問（⑴ ⑵ …）。小問の文と、その小問の空欄を並べて見せるために返す。"""

    number: int
    text: str


class QuizImage(BaseModel):
    """問題の図。url はログインした利用者だけが開ける。"""

    label: str | None = None
    url: str
    sub_question_number: int | None = None


class QuizQuestion(BaseModel):
    question_id: int
    grade: Literal[1, 2]
    year: int
    field: str
    number: int | None = None
    text: str
    # 問題の図（表・グラフなど）。登録した順。図のない問題は []
    images: list[QuizImage] = Field(default_factory=list)
    blanks: list[QuizBlank]
    # 以下は分類と小問のために足した項目。今の画面は使わない
    subfield: str | None = None
    question_type: QuestionType = "fill_in"
    peer_review_required: bool = False
    exam_type: ExamType = "second"
    period: str | None = None
    sub_questions: list[QuizSubQuestion] = Field(default_factory=list)


class QuizSessionResponse(BaseModel):
    questions: list[QuizQuestion]


class FilterSubfield(BaseModel):
    subfield_id: int
    field: str
    theme: str
    name: str


class FiltersResponse(BaseModel):
    grades: list[Literal[1, 2]]
    years: list[int]
    fields: list[str]
    # 出題できる問題がある小分類。今の画面は使わない
    subfields: list[FilterSubfield] = Field(default_factory=list)
