"""Cookie認証を用いる書き込みAPI用のOrigin / Referer検証。"""

from urllib.parse import urlsplit

from fastapi import HTTPException, Request

from app.core.config import settings


def _origin_of(url: str) -> str | None:
    """スキーム・ホスト・ポートまでの厳密なOrigin文字列に変換する。"""
    parsed = urlsplit(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc or parsed.username:
        return None
    # schemeとhostnameはURLの構文上大文字でも同じものとして扱う。
    return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"


def require_trusted_origin(request: Request) -> None:
    """クロスサイトからのCookieを悪用した書き込み要求を拒否する。

    この依存関係は以後のすべての状態変更APIにも適用すること。
    正式なCSRF方式はデプロイ構成に合わせて最終レビューする。
    """
    allowed = {_origin_of(origin) for origin in settings.cors_origins}
    if settings.environment != "production":
        allowed.add(_origin_of(str(request.base_url)))

    supplied_origin = request.headers.get("origin")
    if supplied_origin is not None:
        source_origin = _origin_of(supplied_origin)
    else:
        referer = request.headers.get("referer")
        source_origin = _origin_of(referer) if referer else None

    if source_origin is None or source_origin not in allowed:
        raise HTTPException(status_code=403, detail="許可されていない送信元です。")
