from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


class ExamDateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    exam_date: date
    # 対象級（"1", "2", None＝両方・共通）(F21)
    grade: str | None = None
    # 編集画面を開いたときの更新回数。送られてきたら今の値と比べ、違えば409（ほかの人が先に保存した）。
    # 送られてこなければ比べずに保存する（今までの画面・取り込みのため）
    version: int | None = Field(default=None, gt=0)


class LearnerExamSettingsInput(BaseModel):
    """学習者が自分で設定する受ける級・学習中・選択した試験日一覧 (F20, F21, F22)。"""

    model_config = ConfigDict(extra="forbid")
    # "1", "2", "both", または None
    target_grade: str | None = None
    is_studying: bool = True
    selected_exam_date_ids: list[int] = Field(default_factory=list)
