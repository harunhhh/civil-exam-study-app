"""ログイン・ログアウト・ログイン状態確認のAPI。"""

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.registration_domains import default_email_suffix
from app.core.request_origin import require_trusted_origin
from app.core.session_tokens import generate_session_token, session_token_digest
from app.db.session import get_db
from app.schemas.auth import CurrentUser, LoginRequest
from app.services.auth import (
    COOKIE_NAME,
    COOKIE_PATH,
    SessionRepository,
    UserRepository,
    authenticate,
    create_session,
    get_current_user,
    get_session_repository,
    get_user_repository,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def set_session_cookie(response: Response, token: str, max_age: int) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path=COOKIE_PATH,
        max_age=max_age,
    )


# F18: ログイン画面の新規登録および POST /api/auth/register を廃止


@router.get("/email-domain", summary="メール欄に最初から入れるドメイン")
def email_domain(db: Session = Depends(get_db)):
    """ログイン・登録のメール欄に最初から入れる「@ドメイン」。

    画面にドメインを直書きしないよう、.env の SHIKAKU_REGISTRATION_ALLOWED_DOMAINS の
    1 つ目（未設定時は既存利用者のドメイン）を返す。ログイン前に使うので、ログインは要らない。
    設定が空なら null（欄は空のまま）。
    """
    return {"suffix": default_email_suffix(db)}


@router.post("/login", response_model=CurrentUser, summary="ログイン")
def login(
    payload: LoginRequest,
    response: Response,
    _: None = Depends(require_trusted_origin),
    users: UserRepository = Depends(get_user_repository),
    sessions: SessionRepository = Depends(get_session_repository),
) -> CurrentUser:
    """正しい認証情報ならセッションを作り、HttpOnly Cookieを発行する。"""
    user = authenticate(str(payload.email), payload.password, users)
    token = generate_session_token()
    # 「ログイン状態を保持する」を選んだときだけ長くする。DBの期限とCookieの期限はそろえる
    ttl = (
        settings.remember_session_ttl_seconds if payload.remember else settings.session_ttl_seconds
    )
    create_session(user, sessions, token, ttl)
    set_session_cookie(response, token, ttl)
    return CurrentUser(
        id=user.id,
        email=user.email,
        role=user.role,
        name=user.name,
    )


@router.get("/me", response_model=CurrentUser, summary="ログイン状態確認")
def me(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="ログアウト")
def logout(
    request: Request,
    response: Response,
    _: None = Depends(require_trusted_origin),
    sessions: SessionRepository = Depends(get_session_repository),
) -> None:
    """セッションを無効化し、ブラウザCookieも削除する。"""
    token = request.cookies.get(COOKIE_NAME)
    if token:
        sessions.delete(session_token_digest(token))
    response.delete_cookie(key=COOKIE_NAME, path=COOKIE_PATH)
