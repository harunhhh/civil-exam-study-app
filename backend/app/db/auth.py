"""チームのusers・sessionsを認証サービスの契約に変換する。"""

from datetime import UTC, datetime

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models import LoginSession, User
from app.services.auth import LOCK_AFTER_FAILURES, AuthSession, AuthUser


class DatabaseUserRepository:
    def __init__(self, db: Session):
        self.db = db

    @staticmethod
    def _record(user: User | None) -> AuthUser | None:
        if user is None:
            return None
        return AuthUser(
            id=user.user_id,
            email=user.login_id,
            name=user.name,
            role=user.role,
            password_hash=user.password_hash,
            is_active=user.deleted_at is None,
            target_grade=user.target_grade,
            is_studying=user.is_studying,
            failed_login_count=user.failed_login_count,
            locked_at=user.locked_at,
        )

    def get_by_email(self, email: str) -> AuthUser | None:
        return self._record(self.db.scalar(select(User).where(User.login_id == email.lower())))

    def get_by_id(self, user_id: int) -> AuthUser | None:
        return self._record(self.db.get(User, user_id))

    def record_login_failure(self, user_id: int) -> int:
        """ログイン失敗回数を1増やし、3回に達したら locked_at を設定する (F19)。"""
        user = self.db.get(User, user_id)
        if user is None:
            return 0
        user.failed_login_count += 1
        if user.failed_login_count >= LOCK_AFTER_FAILURES and user.locked_at is None:
            user.locked_at = datetime.now(UTC)
        self.db.commit()
        return user.failed_login_count

    def reset_login_failure(self, user_id: int) -> None:
        """ログイン成功時に失敗回数をリセットする (F19)。"""
        user = self.db.get(User, user_id)
        if user is not None and user.failed_login_count > 0:
            user.failed_login_count = 0
            self.db.commit()


class DatabaseSessionRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(
        self,
        token_digest: str,
        user_id: int,
        expires_at: datetime,
        password_hash: str | None = None,
    ) -> bool:
        # 同時にログインできるのは1か所だけ。ほかの場所のログイン状態に印を付けて無効にし、
        # 新しい行の追加と同じトランザクションで確定する（同時のログインで両方残らないように）
        self.db.execute(
            update(LoginSession)
            .where(LoginSession.user_id == user_id, LoginSession.replaced_at.is_(None))
            .values(replaced_at=datetime.now(UTC))
        )
        self.db.add(LoginSession(token_digest=token_digest, user_id=user_id, expires_at=expires_at))
        self.db.flush()
        if password_hash is not None:
            # 照合の間に管理者がパスワードを再設定（またはユーザを削除）していたら作らない。
            # 書き込みを始めたので、確定するまで再設定の書き込みは割り込めない
            current = self.db.execute(
                select(User.password_hash, User.deleted_at).where(User.user_id == user_id)
            ).one_or_none()
            if current is None or current.password_hash != password_hash or current.deleted_at:
                self.db.rollback()
                return False
        self.db.commit()
        return True

    def get(self, token_digest: str) -> AuthSession | None:
        record = self.db.scalar(
            select(LoginSession).where(LoginSession.token_digest == token_digest)
        )
        if record is None:
            return None
        # SQLiteのDateTimeはUTCでもnaiveに戻るため、認証前にタイムゾーンを補う。
        expiry = record.expires_at
        return AuthSession(
            record.user_id,
            expiry.replace(tzinfo=UTC) if expiry.tzinfo is None else expiry,
            replaced=record.replaced_at is not None,
        )

    def delete(self, token_digest: str) -> None:
        self.db.execute(delete(LoginSession).where(LoginSession.token_digest == token_digest))
        self.db.commit()
