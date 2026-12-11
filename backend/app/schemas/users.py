"""管理者用ユーザ入力。パスワードを出力モデルに入れない。"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictBool, StringConstraints

from app.core.password_policy import PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Password = Annotated[
    str,
    Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH),
]


class UserDetails(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    name: Name
    role: Literal["learner", "admin"]
    # 編集画面を開いたときの更新回数。送られてきたら今の値と比べ、違えば409（ほかの人が先に保存した）。
    # 送られてこなければ比べずに保存する（今までの画面・取り込みのため）
    version: int | None = Field(default=None, gt=0)


class UserCreate(UserDetails):
    password: Password


class PasswordReset(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: Password


class StudyStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_studying: StrictBool
    version: int = Field(gt=0)


class TargetGradeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    target_grade: Literal["1", "2", "both"] | None
    version: int = Field(gt=0)
