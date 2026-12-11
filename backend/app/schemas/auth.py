"""ログイン時のリクエスト形式。API本体の追加はDB準備後に行う。"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.users import Name, Password


class LoginRequest(BaseModel):
    """会社メールアドレス＋パスワード方式の入力形式。"""

    email: EmailStr
    password: str = Field(min_length=1, max_length=1024)
    remember: bool = Field(
        default=False,
        description="ログイン状態を保持する。trueなら期限を remember_session_ttl_seconds（既定30日）にする",
    )


class CurrentUser(BaseModel):
    """認証済みユーザの表示用情報。パスワード等の秘密情報は含めない。"""

    id: int
    email: EmailStr
    role: Literal["learner", "admin"]
    name: str = ""


class RegistrationRequest(BaseModel):
    """本人による学習者登録。権限や既存ユーザIDは受け付けない。"""

    model_config = ConfigDict(extra="forbid")
    email: EmailStr = Field(max_length=255)
    password: Password
    name: Name | None = None
