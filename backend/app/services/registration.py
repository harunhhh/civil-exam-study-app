"""本人による新規登録。既存・削除済みアカウントを変更しない。"""

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.passwords import hash_password
from app.core.registration_domains import require_registration_domain
from app.core.session_tokens import session_token_digest
from app.models import LoginSession, User
from app.schemas.auth import CurrentUser, RegistrationRequest

REGISTER_CONFLICT = "このメールアドレスでは登録できません。登録済みの場合はログインし、解決しない場合は管理者に連絡してください。"


def register_learner(db: Session, payload: RegistrationRequest, token: str) -> CurrentUser:
    email = str(payload.email).strip().lower()
    require_registration_domain(email)
    # 管理者の登録APIは削除済みを復元できるが、未認証の自己登録では復元しない。
    # 既存データに大文字が残っている場合も、同じアドレスとして扱う。
    if db.scalar(select(User.user_id).where(func.lower(User.login_id) == email)) is not None:
        raise HTTPException(409, REGISTER_CONFLICT)
    user = User(
        login_id=email,
        name=payload.name or email.split("@", 1)[0][:100],
        role="learner",
        password_hash=hash_password(payload.password),
    )
    try:
        db.add(user)
        db.flush()
        result = CurrentUser(id=user.user_id, email=email, role="learner")
        db.add(
            LoginSession(
                token_digest=session_token_digest(token),
                user_id=user.user_id,
                expires_at=datetime.now(UTC) + timedelta(seconds=settings.session_ttl_seconds),
            )
        )
        # 登録と初回ログインは同じトランザクション。セッション保存失敗時に利用者だけ残さない。
        db.commit()
    except IntegrityError:
        db.rollback()
        # 同じアドレスの同時登録もDBの一意制約で拒否する。
        raise HTTPException(409, REGISTER_CONFLICT) from None
    return result
