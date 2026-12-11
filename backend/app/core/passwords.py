"""パスワードをArgon2idでハッシュ化・検証する（DBアクセスを含めない）。"""

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

# 既定のパラメータはargon2-cffiライブラリの推奨設定を利用する。
# 運用サーバーで計測したうえで必要なら変更する。
_password_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    """パスワードを不可逆なハッシュにする。元のパスワードを保存しない。"""
    if not password:
        raise ValueError("パスワードは空にできません。")
    return _password_hasher.hash(password)


def verify_password(password: str, stored_hash: str) -> bool:
    """保存済みハッシュと照合する。入力ミスや無効なハッシュはFalseにする。"""
    if not stored_hash or not password:
        return False
    try:
        return bool(_password_hasher.verify(stored_hash, password))
    except (InvalidHashError, VerificationError):
        return False


def password_needs_rehash(stored_hash: str) -> bool:
    """ハッシュ設定の変更後に再ハッシュが必要か確認する。"""
    if not stored_hash:
        return True
    try:
        return _password_hasher.check_needs_rehash(stored_hash)
    except (InvalidHashError, VerificationError):
        return True
