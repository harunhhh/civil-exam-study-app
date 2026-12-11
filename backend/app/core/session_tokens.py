"""不透明なセッショントークン生成とハッシュ化。平文トークンはDBに保管しない。"""

import hashlib
import secrets


def generate_session_token() -> str:
    """暗号学的に安全な256ビット以上のランダム値を生成する。"""
    return secrets.token_urlsafe(32)


def session_token_digest(token: str) -> str:
    """DBの照合用にSHA-256ダイジェストを生成。"""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
