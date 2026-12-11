"""問題の編集入力。空欄IDを保持するためIDまたは既存ラベルで対応付ける。"""

import re
from typing import Annotated, Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.core.image_paths import validate_image_path

AnswerText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
# 正答・別解。記述（short_answer）の模範解答は表の形（【表】…）で数百文字になるので長めにする
ModelAnswerText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)
]
KeyPointText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100000)]
# 経験記述は正解が一つに決まらず、このアプリの保存・採点対象外
QuestionType = Literal["fill_in", "short_answer", "correction"]
ClassificationStatus = Literal["unchecked", "checked", "needs_review"]
# 試験の区分。必須問題／選択問題(1)／選択問題(2)／選択問題（(1)(2) の区別がない年度）
ExamSection = Literal["required", "elective_1", "elective_2", "elective", "original"]


class ImageInput(BaseModel):
    """問題・解答の図。画像ファイルは data/images に置き、その場所を送る。"""

    model_config = ConfigDict(extra="forbid")
    # 画面に出す名前（例：図1、表-1）。なければ空
    label: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)] | None
    ) = None
    # data/ からの相対パス（例：images/R5_1級_問題4_図1.png）
    image_path: str = Field(max_length=255)

    @field_validator("image_path")
    @classmethod
    def safe_image_path(cls, value):
        return validate_image_path(value)


class BlankImageInput(ImageInput):
    purpose: Literal["explanation", "alternative"] = "explanation"


class QuestionImageInput(ImageInput):
    sub_question_number: int | None = Field(default=None, gt=0, le=50)


def check_images(images: list[ImageInput] | None) -> None:
    """同じ問題（空欄）に、同じファイル・同じラベルを2回つながない。"""
    if not images:
        return
    paths = [
        (
            image.image_path,
            (getattr(image, "sub_question_number", None), getattr(image, "purpose", None)),
        )
        for image in images
    ]
    labels = [
        (
            image.label,
            (getattr(image, "sub_question_number", None), getattr(image, "purpose", None)),
        )
        for image in images
        if image.label
    ]
    if len(set(paths)) != len(paths):
        raise ValueError("同じ図のファイルを2回指定しています。")
    if len(set(labels)) != len(labels):
        raise ValueError("図の名前（図1など）が重複しています。")


class BlankInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    blank_id: int | None = Field(default=None, gt=0)
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10)]
    correct_answer: Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)]
    alt_answers: list[ModelAnswerText] = Field(default_factory=list, max_length=100)
    choices: list[AnswerText] | None = Field(default=None, max_length=100)
    # どの小問の空欄か（⑴ なら 1）。送らなければ今の値のまま
    sub_question_number: int | None = Field(default=None, gt=0, le=50)
    # 記述で答える数と採点のポイント。今の画面は送らない。送られてこなければ今の値のまま
    answer_count: int | None = Field(default=None, gt=0, le=20)
    key_points: list[KeyPointText] | None = Field(default=None, max_length=20)
    # 解答の図。採点のあとに正答と一緒に見せる。送られてこなければ今の図のまま、[] なら全部外す
    images: list[BlankImageInput] | None = Field(default=None, max_length=40)

    @model_validator(mode="after")
    def valid_choices(self):
        check_images(self.images)
        if any(
            sum(image.purpose == purpose for image in self.images or []) > 20
            for purpose in ("explanation", "alternative")
        ):
            raise ValueError("画像は追加先ごとに20枚以内にしてください。")
        if self.choices and (
            (bool(self.correct_answer) and self.correct_answer not in self.choices)
            or len(self.choices) != len(set(self.choices))
        ):
            raise ValueError("選択肢には正答を含め、重複しない語句を指定してください。")
        return self


class SubQuestionInput(BaseModel):
    """小問（⑴ ⑵ …）。空欄は {{イ}} の形で書く。"""

    model_config = ConfigDict(extra="forbid")
    number: int = Field(gt=0, le=50)
    sub_question_id: int | None = Field(default=None, gt=0)
    text: LongText


class QuestionInput(BaseModel):
    """問題の登録・編集の入力。

    subfield_id 以降は分類と小問のために足した項目で、今の画面は送らない。
    送られてこなかった項目は、編集のときは今の値を残す（初期値に戻さない）。
    """

    model_config = ConfigDict(extra="forbid")
    grade: Literal[1, 2]
    year: int = Field(ge=2008, le=9999)
    number: int = Field(gt=0)
    # 大分類。null は「未分類」（要確認などで決めていない）
    field_id: int | None = Field(gt=0)
    text: LongText
    # 問題の図。送られてこなければ今の図のまま、[] なら全部外す
    images: list[QuestionImageInput] | None = Field(default=None, max_length=1020)
    blanks: list[BlankInput] = Field(min_length=1, max_length=100)
    subfield_id: int | None = Field(default=None, gt=0)
    question_type: QuestionType = "fill_in"
    classification_status: ClassificationStatus = "unchecked"
    classification_note: str | None = Field(default=None, max_length=2000)
    sub_questions: list[SubQuestionInput] | None = Field(default=None, max_length=50)
    # 試験の区分と元の PDF の場所。今の画面は送らない。送られてこなければ今の値のまま
    exam_section: ExamSection | None = None
    source: str | None = Field(default=None, max_length=255)
    editor_state: dict[str, Any] | None = None
    preserve_removed: bool = False
    # 編集画面を開いたときの更新回数。送られてきたら今の値と比べ、違えば409（ほかの人が先に保存した）。
    # 送られてこなければ比べずに保存する（今までの画面・取り込みのため）
    version: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def valid_blanks(self):
        check_images(self.images)
        numbers = {sub.number for sub in self.sub_questions or []}
        if self.sub_questions is not None and any(
            image.sub_question_number is not None and image.sub_question_number not in numbers
            for image in self.images or []
        ):
            raise ValueError("画像の小問番号が小問の一覧にありません。")
        for number in {image.sub_question_number for image in self.images or []}:
            if sum(image.sub_question_number == number for image in self.images or []) > 20:
                raise ValueError("画像は追加先ごとに20枚以内にしてください。")
        blank_formats = (self.editor_state or {}).get("blank_formats", {})
        if (
            not isinstance(blank_formats, dict)
            or len(blank_formats) > 100
            or any(
                key not in {blank.label for blank in self.blanks}
                or value not in {"experience", "fill_in", "choice", "short_answer", "correction"}
                for key, value in blank_formats.items()
            )
        ):
            raise ValueError("解答ごとの問題形式を確認してください。")
        early_formats = (self.editor_state or {}).get("formats", {})
        if not isinstance(early_formats, dict):
            raise ValueError("小問の問題形式を確認してください。")  # noqa: TRY004  Pydanticの入力検証
        labels = [blank.label for blank in self.blanks]
        ids = [blank.blank_id for blank in self.blanks if blank.blank_id is not None]
        duplicates = sorted({label for label in labels if labels.count(label) > 1})
        if duplicates:
            raise ValueError(
                "空欄記号「"
                + "、".join(duplicates)
                + "」が重複しています。空欄一覧では各記号を1回ずつ登録してください。"
            )
        if len(set(ids)) != len(ids):
            raise ValueError("同じ空欄を複数回指定しています。空欄一覧を確認してください。")
        if self.sub_questions is not None:
            numbers = [s.number for s in self.sub_questions]
            if len(set(numbers)) != len(numbers):
                raise ValueError("小問の番号を重複して指定できません。")
            if any(
                b.sub_question_number is not None and b.sub_question_number not in numbers
                for b in self.blanks
            ):
                raise ValueError("空欄の小問の番号は、小問の一覧にある番号を指定してください。")
            texts = [self.text, *(s.text for s in self.sub_questions)]
        elif not blank_labels(self.text):
            # 小問に分けた問題を今の画面で編集すると、前文だけが送られてくる。
            # 小問の文は DB にあるので、照合はサービス側で行う
            return self
        else:
            texts = [self.text]
        formats = (self.editor_state or {}).get("formats", {})
        if (
            not isinstance(formats, dict)
            or len(formats) > 51
            or any(
                key not in {"0", *(str(sub.number) for sub in self.sub_questions or [])}
                or value not in {"experience", "fill_in", "choice", "short_answer", "correction"}
                for key, value in formats.items()
            )
        ):
            raise ValueError("小問の問題形式を確認してください。")
        if formats or blank_formats:
            for number in {blank.sub_question_number or 0 for blank in self.blanks}:
                kind = formats.get(str(number), self.question_type)
                required_labels = {
                    b.label
                    for b in self.blanks
                    if (b.sub_question_number or 0) == number
                    and blank_formats.get(b.label, kind) not in {"experience", "short_answer"}
                }
                if not required_labels:
                    continue
                text = (
                    self.text
                    if number == 0
                    else next(sub.text for sub in self.sub_questions or [] if sub.number == number)
                )
                message = blank_mismatch_message(
                    (blank_labels(text) & required_labels) | (blank_labels(text) - set(labels)),
                    required_labels,
                )
                if message:
                    raise ValueError(message)
            # 前文だけの形式ではなく、実際に解答する小問から互換用の親形式を決める。
            self.question_type = (
                "short_answer"
                if any(
                    blank_formats.get(
                        blank.label,
                        formats.get(str(blank.sub_question_number or 0), self.question_type),
                    )
                    in {"short_answer", "experience"}
                    for blank in self.blanks
                )
                else "fill_in"
            )
            return self
        if self.question_type in {"short_answer", "experience"}:
            return self
        markers = set().union(*(blank_labels(t) for t in texts))
        message = blank_mismatch_message(markers, set(labels))
        if message:
            raise ValueError(message)
        return self


def blank_labels(text: str) -> set[str]:
    """問題文の {{イ}} から空欄記号を取り出す。"""
    return set(re.findall(r"\{\{([^{}]+)\}\}", text))


def blank_mismatch_message(markers: set[str], labels: set[str]) -> str | None:
    """本文（小問の文を含む）の空欄記号と空欄一覧が合わないときの案内。合っていれば None。"""
    missing = markers - labels
    unused = labels - markers
    if not missing and not unused:
        return None
    messages = []
    if missing:
        messages.append(
            "本文にある記号「"
            + "、".join(label[:10] for label in sorted(missing))
            + "」を空欄一覧に追加してください。"
        )
    if unused:
        messages.append(
            "空欄一覧の記号「"
            + "、".join(sorted(unused))
            + "」を本文へ{{記号}}の形で挿入するか、不要なら一覧から外してください。"
        )
    return " ".join(messages)
