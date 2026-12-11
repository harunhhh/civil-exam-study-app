"""管理者CSV登録。全行を検証し、新規ユーザだけを一括保存する。"""

import csv
import io

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.passwords import hash_password
from app.core.registration_domains import require_registration_domain
from app.models import User
from app.schemas.users import UserCreate
from app.services.database import commit
from app.services.users import public_user

MAX_USER_CSV_BYTES = 1024 * 1024
MAX_USER_CSV_ROWS = 500
COLUMNS = ["login_id", "name", "password", "role"]
LABELS = {"email": "メールアドレス", "name": "名前", "password": "パスワード"}


def read_user_csv(data: bytes, db: Session) -> list[UserCreate]:
    if not data or len(data) > MAX_USER_CSV_BYTES:
        raise HTTPException(400, "CSVは空でない1MB以内のファイルを指定してください。")
    try:
        source = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            source = data.decode("cp932")
        except UnicodeDecodeError:
            raise HTTPException(400, "CSVはUTF-8またはCP932で保存してください。") from None
    reader = csv.reader(io.StringIO(source, newline=""), strict=True)
    users = []
    seen = set()
    errors = []
    count = 0
    try:
        if next(reader, None) != COLUMNS:
            raise HTTPException(400, "見出しを「login_id,name,password,role」の順にしてください。")
        for row in reader:
            line = reader.line_num
            if not row:
                continue
            count += 1
            if count > MAX_USER_CSV_ROWS:
                raise HTTPException(400, "CSVは500件以内に分割してください。")
            if len(row) != 4:
                errors.append(f"{line}行目：列数を4列にしてください。")
                continue
            email, name, password, role = row
            role = role.strip()
            if role not in ("1", "2"):
                errors.append(f"{line}行目：権限は1（管理者）または2（学習者）にしてください。")
                continue
            try:
                user = UserCreate(
                    email=email.strip(),
                    name=name,
                    password=password,
                    role="admin" if role == "1" else "learner",
                )
            except ValidationError as exc:
                fields = "・".join(
                    dict.fromkeys(
                        LABELS.get(str(error["loc"][0]), "入力内容") for error in exc.errors()
                    )
                )
                errors.append(f"{line}行目：{fields}を確認してください（パスワードは8〜24文字）。")
                continue
            user.email = str(user.email).lower()
            try:
                require_registration_domain(user.email, db)
            except HTTPException as exc:
                errors.append(f"{line}行目：{exc.detail}")
                continue
            if user.email in seen:
                errors.append(f"{line}行目：CSV内でメールアドレスが重複しています。")
            seen.add(user.email)
            if db.scalar(select(User.user_id).where(User.login_id == user.email)) is not None:
                errors.append(f"{line}行目：登録済みのメールアドレスです（削除済みを含む）。")
            users.append(user)
    except csv.Error:
        raise HTTPException(400, "CSVの引用符やセルの長さを確認してください。") from None
    if errors:
        raise HTTPException(400, "登録していません。\n" + "\n".join(errors[:30]))
    if not users:
        raise HTTPException(400, "CSVにユーザの行がありません。")
    return users


def import_user_csv(data: bytes, db: Session, preview: bool):
    users = read_user_csv(data, db)
    if preview:
        return {"items": [{"email": u.email, "name": u.name, "role": u.role} for u in users]}
    try:
        records = [
            User(
                login_id=str(u.email),
                name=u.name,
                role=u.role,
                password_hash=hash_password(u.password),
            )
            for u in users
        ]
        db.add_all(records)
        commit(db)
        return {"items": [public_user(user) for user in records]}
    except Exception:
        db.rollback()
        raise
