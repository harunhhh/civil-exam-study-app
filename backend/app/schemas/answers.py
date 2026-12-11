"""採点APIの入出力。空欄の省略は無解答として扱う。"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class BlankAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    blank_id: int = Field(gt=0)
    answer: str = Field(default="", max_length=255)
    # 自己採点（短文記述・誤りを正すだけ）：答えを見た利用者が選んだ正誤。省略すると自動で採点する
    self_judged: bool | None = None


class AnswerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_id: int = Field(gt=0)
    answers: list[BlankAnswer] = Field(max_length=100)
    # 一問一答では送信した空欄だけを採点し、残りの空欄の履歴を作らない。
    submitted_only: bool = False
    # 小問ごとに答えるときの小問の番号（⑴ なら 1）。指定すると、その小問の空欄だけを採点・記録する。
    # 省略すると、今までどおり大問の空欄を全部採点する（送られなかった空欄は無解答）
    sub_question_number: int | None = Field(default=None, gt=0, le=50)
    # 自己採点の1回目：履歴を残さずに正答・解説・図だけを返す（短文記述・誤りを正すだけ）
    reveal_only: bool = False
    # 管理者が作った模擬試験の中で答えたときの模擬試験（F31・F34）。短文記述は自己採点せず、
    # 採点者が判定するまで採点待ちにする
    mock_exam_id: int | None = Field(default=None, gt=0)
    exam_type: Literal["first", "second"] = "second"

    @model_validator(mode="after")
    def unique_blanks(self):
        if len({answer.blank_id for answer in self.answers}) != len(self.answers):
            raise ValueError("空欄を重複して指定できません。")
        if self.reveal_only and any(a.self_judged is not None for a in self.answers):
            raise ValueError("答えを見るだけのときは、自己採点の結果を送れません。")
        if self.mock_exam_id is not None and (
            self.reveal_only or any(a.self_judged is not None for a in self.answers)
        ):
            raise ValueError("模擬試験では、答えを見たり自己採点したりできません。")
        return self


class ResultImage(BaseModel):
    """採点のあとに見せる解答の図。url はログインした利用者だけが開ける。"""

    label: str | None
    url: str
    purpose: str = "explanation"


class BlankResult(BaseModel):
    blank_id: int
    # 模擬試験の記述問題は、採点者が判定するまで空（採点待ち・F34）
    is_correct: bool | None
    correct_answer: str
    # 採点後・自己採点の解答例表示で公開する文字の別解。未登録なら空配列。
    alt_answers: list[str] = Field(default_factory=list)
    explanation: str | None
    # 解答の図（表・グラフなど）。登録した順
    images: list[ResultImage] = []


class AnswerResponse(BaseModel):
    results: list[BlankResult]
    is_correct: bool
