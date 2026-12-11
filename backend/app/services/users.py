"""ユーザ管理。削除・パスワード変更時は全セッションを失効させる。"""

from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.passwords import hash_password
from app.core.registration_domains import require_registration_domain
from app.models import LoginSession, User
from app.schemas.users import StudyStatusUpdate, TargetGradeUpdate, UserCreate, UserDetails
from app.services.database import check_version, commit, flush, require_restorable, utc


def public_user(user: User, restored=False):
    return {
        "user_id": user.user_id,
        "email": user.login_id,
        "name": user.name,
        "role": user.role,
        "target_grade": user.target_grade,
        "is_studying": user.is_studying,
        "deleted_at": utc(user.deleted_at) if user.deleted_at else None,
        "locked_at": utc(user.locked_at) if user.locked_at else None,
        "restored": restored,
        "version": user.version,
    }


def target_user(db: Session, user_id: int, deleted=False) -> User:
    user = db.get(User, user_id)
    if user is None or (not deleted and user.deleted_at is not None):
        raise HTTPException(404, "ユーザが見つかりません。")
    return user


def revoke_sessions(db: Session, user_id: int) -> None:
    db.execute(delete(LoginSession).where(LoginSession.user_id == user_id))


def ensure_admin_remains(db: Session) -> None:
    """変更をDBに書き込んだあとで、有効な管理者が残っているか確かめる。残っていなければ取り消す。

    先に数えてから変えると、管理者2人が同時にお互いを外したとき、どちらも「2人いる」と数えて
    両方とも通り、管理者が0人になる（負荷試験で40回中39回再現）。先に書き込めば、SQLiteは
    書き込みを1つずつ行うので、後の人は前の人の変更が確定してから数えることになる。
    """
    flush(db)
    count = db.scalar(
        select(func.count())
        .select_from(User)
        .where(User.role == "admin", User.deleted_at.is_(None))
    )
    if count == 0:
        db.rollback()
        raise HTTPException(400, "最後の管理者は削除・学習者への変更ができません。")


def save_user(db: Session, payload: UserDetails, user_id: int | None = None):
    email = str(payload.email).lower()
    if user_id is None:
        require_registration_domain(email, db)
    existing = db.scalar(select(User).where(User.login_id == email))
    restored = False
    if user_id is None:
        if existing and existing.deleted_at is None:
            raise HTTPException(400, "このメールアドレスは既に登録されています。")
        if existing:
            require_restorable(existing.deleted_at)
            restored = True
            user = existing
            user.deleted_at = None
            revoke_sessions(db, user.user_id)
            check_version(user, None)
        else:
            user = User(login_id=email)
            db.add(user)
        assert isinstance(payload, UserCreate)
        user.password_hash = hash_password(payload.password)
    else:
        user = target_user(db, user_id)
        if existing and existing.user_id != user.user_id:
            raise HTTPException(400, "このメールアドレスは既に登録されています。")
        if user.login_id != email or user.role != payload.role:
            revoke_sessions(db, user.user_id)
    user.login_id, user.name, user.role = email, payload.name, payload.role
    if user_id is not None:
        # 読み込みが終わってから比べる（途中の読み込みで自動の書き込みが起きないように）
        check_version(user, payload.version)
    if user_id is not None and payload.role != "admin":
        ensure_admin_remains(db)
    commit(db)
    return public_user(user, restored)


def delete_user(db: Session, user_id: int, actor_id: int):
    user = target_user(db, user_id)
    if user_id == actor_id:
        raise HTTPException(400, "自分自身は削除できません。")
    user.deleted_at = datetime.now(UTC)
    revoke_sessions(db, user_id)
    ensure_admin_remains(db)
    commit(db)


def restore_user(db: Session, user_id: int):
    user = target_user(db, user_id, deleted=True)
    require_restorable(user.deleted_at)
    user.deleted_at = None
    commit(db)
    return public_user(user, True)


def reset_password(db: Session, user_id: int, password: str):
    user = target_user(db, user_id)
    user.password_hash = hash_password(password)
    # 3回間違えて止まった人に新しいパスワードを渡す場面が多いので、ロックも一緒に解除する（F19）
    user.locked_at = None
    user.failed_login_count = 0
    revoke_sessions(db, user_id)
    commit(db)


def unlock_user(db: Session, user_id: int):
    """パスワードを3回続けて間違えて止まったログインを、管理者が解除する（F19）。

    ログインの失敗で止まるときも更新回数は増やさないので、解除でも増やさない
    （編集画面を開いたまま解除しても、そのまま保存できるように）。
    """
    user = target_user(db, user_id)
    user.locked_at = None
    user.failed_login_count = 0
    commit(db)
    return public_user(user)


def update_study_status(
    db: Session, user_id: int, payload: StudyStatusUpdate, by: int | None = None
):
    from app.services.study_periods import sync_study_period

    user = target_user(db, user_id)
    if user.role != "learner":
        raise HTTPException(400, "学習者の学習状況だけを変更できます。")
    check_version(user, payload.version)
    user.is_studying = payload.is_studying
    # 学習中にしたら学習期間を始め、外したら終える（17）
    sync_study_period(db, user, by)
    commit(db)
    return public_user(user)


def update_target_grade(db: Session, user_id: int, payload: TargetGradeUpdate):
    user = target_user(db, user_id)
    if user.role != "learner":
        raise HTTPException(400, "学習者の受ける級だけを変更できます。")
    check_version(user, payload.version)
    user.target_grade = payload.target_grade
    commit(db)
    return public_user(user)
