"""経験記述のフォーマットと答え（F35）の入力。"""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
MAX_SECTIONS = 30
MAX_ANSWER_CHARS = 5000


class ExperienceSection(BaseModel):
    """フォーマットの1つの書く欄。label は設問、hint は書き方の説明。"""

    model_config = ConfigDict(extra="forbid")
    label: Title
    group: Literal["overview", "question1", "question2"] | None = None
    hint: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""
    # 書ける文字数の上限。空なら MAX_ANSWER_CHARS まで
    max_chars: int | None = Field(default=None, ge=1, le=MAX_ANSWER_CHARS)


class ExperienceDocument(BaseModel):
    model_config = ConfigDict(extra="forbid")
    introduction: Annotated[str, StringConstraints(max_length=4000)] = ""
    overview_title: Annotated[str, StringConstraints(max_length=100)] = ""
    overview_instruction: Annotated[str, StringConstraints(max_length=4000)] = ""
    notice: Annotated[str, StringConstraints(max_length=4000)] = ""
    question1_title: Annotated[str, StringConstraints(max_length=100)] = ""
    question1_instruction: Annotated[str, StringConstraints(max_length=4000)] = ""
    question2_title: Annotated[str, StringConstraints(max_length=100)] = ""
    question2_instruction: Annotated[str, StringConstraints(max_length=4000)] = ""


class ExperienceFormatInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Title
    document: ExperienceDocument | None = None
    grade: Literal["1", "2"]
    sections: list[ExperienceSection] = Field(min_length=1, max_length=MAX_SECTIONS)
    is_active: bool = False
    # 編集画面を開いた時点の更新日時。ほかの人が先に保存していたら409にする
    expected_updated_at: datetime | None = None


class ExperienceAnswerInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    experience_format_id: int = Field(ge=1)
    # フォーマットの欄の順に、書いた答え
    answers: list[Annotated[str, StringConstraints(max_length=MAX_ANSWER_CHARS)]] = Field(
        max_length=100
    )
    # 模擬試験の中で書いた答えなら、その模擬試験（F34 の相互採点の対象になる）
    mock_exam_id: int | None = Field(default=None, ge=1)
    expected_updated_at: datetime | None = None
