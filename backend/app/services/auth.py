"""ログイン・セッション検証と権限判定。"""

import threading
from collections import OrderedDict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal, Protocol

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.password_policy import PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH
from app.core.passwords import hash_password, verify_password
from app.core.session_tokens import session_token_digest
from app.db.session import get_db
from app.schemas.auth import CurrentUser

COOKIE_NAME = "shikaku_session"
COOKIE_PATH = "/api"


@dataclass(frozen=True)
class AuthUser:
    """ユーザDBから認証時に必要な情報だけ取り出したもの。"""

    id: int
    email: str
    role: Literal["learner", "admin"]
    password_hash: str
    is_active: bool = True
    target_grade: str | None = None
    is_studying: bool = True
    failed_login_count: int = 0
    locked_at: datetime | None = None
    name: str = ""


@dataclass(frozen=True)
class AuthSession:
    """セッションストアから返す記録。"""

    user_id: int
    expires_at: datetime
    # 同じユーザが別の場所でログインしたため、使えなくなったログイン状態
    replaced: bool = False


SESSION_REPLACED = "別の場所で同じアカウントにログインされたため、ログアウトしました。もう一度ログインしてください。"
# この回数だけ続けてパスワードを間違えると、ログインを止める (F19)
LOCK_AFTER_FAILURES = 3
ACCOUNT_LOCKED = "このアカウントは連続してログインに失敗したためロックされています。管理者にロック解除を依頼してください。"
# パスワードが正しいときだけ返す。知らない人には登録されていない人と同じ表示にする
ACCOUNT_DELETED = (
    "このアカウントは削除されています。引き続き使う場合は、管理者に復元を依頼してください。"
)


class UserRepository(Protocol):
    def get_by_email(self, email: str) -> AuthUser | None: ...
    def get_by_id(self, user_id: int) -> AuthUser | None: ...
    def record_login_failure(self, user_id: int) -> int: ...
    def reset_login_failure(self, user_id: int) -> None: ...


class SessionRepository(Protocol):
    # password_hash が今のハッシュと違えば作らずに False を返す
    def create(
        self,
        token_digest: str,
        user_id: int,
        expires_at: datetime,
        password_hash: str | None = None,
    ) -> bool: ...
    def get(self, token_digest: str) -> AuthSession | None: ...
    def delete(self, token_digest: str) -> None: ...


def get_user_repository(db: Session = Depends(get_db)) -> UserRepository:
    # データクラスを参照するRepositoryとの循環importを避ける。
    from app.db.auth import DatabaseUserRepository

    return DatabaseUserRepository(db)


def get_session_repository(db: Session = Depends(get_db)) -> SessionRepository:
    from app.db.auth import DatabaseSessionRepository

    return DatabaseSessionRepository(db)


# 無効なメールアドレスでも実在ユーザと同様にハッシュ計算を行い、識別を難しくする。
# これはシステム内部のダミー値で、ログインできるテストユーザではない。
_dummy_hash: str | None = None


def _invalid_user_hash() -> str:
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = hash_password("not-a-real-account-STEP3B-dummy")
    return _dummy_hash


# 登録されていない（または削除された）メールアドレスの、続けて間違えた回数 (F19)。
# 登録されている人と同じ「あと○回」「ロック」を返し、表示の違いで登録の有無がわからないようにする。
# 本物のアカウントではないのでDBには残さず、サーバーを起動し直すと消える。
# 大量のアドレスを試されてもメモリを使い切らないよう、古いものから捨てる
_UNKNOWN_FAILURES_LIMIT = 10_000
_unknown_failures: OrderedDict[str, int] = OrderedDict()
_unknown_failures_lock = threading.Lock()


def _record_unknown_failure(email: str) -> int:
    with _unknown_failures_lock:
        count = _unknown_failures.pop(email, 0) + 1
        _unknown_failures[email] = count
        while len(_unknown_failures) > _UNKNOWN_FAILURES_LIMIT:
            _unknown_failures.popitem(last=False)
        return count


def clear_unknown_failures() -> None:
    """テスト用。登録されていないアドレスの回数を空にする。"""
    with _unknown_failures_lock:
        _unknown_failures.clear()


def authenticate(email: str, password: str, users: UserRepository) -> AuthUser:
    """メールとパスワードを検証。不正時には共通エラーを返す。3回連続失敗でアカウントロック (F19)。"""
    email = email.strip().lower()
    user = users.get_by_email(email)
    if user is not None and getattr(user, "locked_at", None) is not None:
        raise HTTPException(status_code=403, detail=ACCOUNT_LOCKED)
    known = user is not None and user.is_active

    hashed = user.password_hash if user is not None else _invalid_user_hash()
    matches = verify_password(password, hashed)
    if matches and user is not None and not user.is_active:
        # 削除された本人には、ロックや打ち間違いではなく削除されたことを伝える。
        # パスワードを知っている人にしか出ないので、登録の有無を探る手がかりにはならない
        raise HTTPException(status_code=403, detail=ACCOUNT_DELETED)
    if not matches or user is None or not user.is_active:
        message = "メールアドレスまたはパスワードが正しくありません。"
        # 決まりの長さ（8〜24文字）に入らないパスワードは、打ち間違いで設定できるものではないので、
        # 3回の回数に数えない（照合はするので、決まりができる前に設定したパスワードでも入れる）
        if not PASSWORD_MIN_LENGTH <= len(password) <= PASSWORD_MAX_LENGTH:
            raise HTTPException(
                status_code=401,
                detail=f"{message}パスワードは{PASSWORD_MIN_LENGTH}〜{PASSWORD_MAX_LENGTH}文字です"
                "（この入力は、ロックまでの回数に数えません）。",
            )
        failed_count = None
        if known and hasattr(users, "record_login_failure"):
            failed_count = users.record_login_failure(user.id)
        if failed_count is not None:
            if failed_count >= LOCK_AFTER_FAILURES:
                raise HTTPException(status_code=403, detail=ACCOUNT_LOCKED)
            message += (
                f"あと{LOCK_AFTER_FAILURES - failed_count}回間違えると、ログインがロックされます。"
            )
        raise HTTPException(status_code=401, detail=message)

    if hasattr(users, "reset_login_failure"):
        users.reset_login_failure(user.id)
    return user


def create_session(
    user: AuthUser, sessions: SessionRepository, token: str, ttl_seconds: int | None = None
) -> None:
    """DBにはトークンのダイジェストだけを登録する。期限を省くと session_ttl_seconds。"""
    expiry = datetime.now(UTC) + timedelta(seconds=ttl_seconds or settings.session_ttl_seconds)
    # 照合に使ったハッシュを渡し、保存の直前にまだ同じか確かめてもらう
    if not sessions.create(session_token_digest(token), user.id, expiry, user.password_hash):
        raise HTTPException(
            status_code=401, detail="メールアドレスまたはパスワードが正しくありません。"
        )


def require_session_token(request: Request) -> str:
    """DBが未準備でも、Cookieのないアクセスには401を返す。"""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="ログインしてください。")
    return token


def get_current_user(
    token: str = Depends(require_session_token),
    users: UserRepository = Depends(get_user_repository),
    sessions: SessionRepository = Depends(get_session_repository),
) -> CurrentUser:
    """期限内のセッションから有効なユーザを特定する。"""
    stored = sessions.get(session_token_digest(token))
    if stored is None or stored.expires_at <= datetime.now(UTC):
        raise HTTPException(
            status_code=401,
            detail="セッションが無効または期限切れです。もう一度ログインしてください。",
        )
    if stored.replaced:
        raise HTTPException(status_code=401, detail=SESSION_REPLACED)
    user = users.get_by_id(stored.user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=401,
            detail="ログイン情報を確認できません。もう一度ログインし、解消しない場合は管理者に連絡してください。",
        )
    return CurrentUser(
        id=user.id,
        email=user.email,
        role=user.role,
        name=user.name,
        is_studying=user.is_studying,
    )


def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    """管理者専用ルーターの依存として、認証と管理者権限を確認する。"""
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="管理者権限が必要です。")
    return user
