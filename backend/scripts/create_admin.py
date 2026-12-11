"""初回管理者を対話的に登録する。パスワードを引数・ログに残さない。"""

import argparse
from getpass import getpass

from pydantic import EmailStr, TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.password_policy import PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH
from app.core.passwords import hash_password
from app.db.session import get_engine
from app.models import User


def main() -> None:
    parser = argparse.ArgumentParser(description="初回管理者の登録")
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    args = parser.parse_args()
    email = str(TypeAdapter(EmailStr).validate_python(args.email)).lower()
    if not args.name.strip() or len(args.name.strip()) > 100:
        parser.error("氏名は1〜100文字で指定してください。")
    password = getpass(f"パスワード（{PASSWORD_MIN_LENGTH}〜{PASSWORD_MAX_LENGTH}文字）: ")
    if not PASSWORD_MIN_LENGTH <= len(password) <= PASSWORD_MAX_LENGTH or password != getpass(
        "パスワード（確認）: "
    ):
        parser.error("パスワードの長さまたは確認入力を見直してください。")
    with Session(get_engine()) as db:
        if db.scalar(select(User).where(User.login_id == email)):
            parser.error("このメールアドレスは既に登録されています。")
        db.add(
            User(
                login_id=email,
                name=args.name.strip(),
                role="admin",
                password_hash=hash_password(password),
            )
        )
        db.commit()
    print("管理者を登録しました。")


if __name__ == "__main__":
    main()
