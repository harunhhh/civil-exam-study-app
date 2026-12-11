"""ログインのロックをサーバー上で解除する（F19）。

管理者が全員ロックされて、画面（ユーザ管理）から解除できる人がいないときに使う。
サーバーにログインできる人しか実行できないので、画面の解除と同じく安全に戻せる。
"""

import argparse

from pydantic import EmailStr, TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_engine
from app.models import User


def main() -> None:
    parser = argparse.ArgumentParser(description="ログインのロックの解除")
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--email", help="ロックを解除するユーザのメールアドレス")
    target.add_argument("--all-admins", action="store_true", help="ロック中の管理者を全員解除する")
    args = parser.parse_args()
    with Session(get_engine()) as db:
        statement = select(User).where(User.deleted_at.is_(None), User.locked_at.is_not(None))
        if args.all_admins:
            statement = statement.where(User.role == "admin")
        else:
            email = str(TypeAdapter(EmailStr).validate_python(args.email)).lower()
            statement = statement.where(User.login_id == email)
        users = db.scalars(statement.order_by(User.user_id)).all()
        if not users:
            print("ロック中のユーザは見つかりませんでした。")
            return
        for user in users:
            user.locked_at = None
            user.failed_login_count = 0
        db.commit()
        for user in users:
            print(f"ロックを解除しました：{user.name}（{user.login_id}）")


if __name__ == "__main__":
    main()
