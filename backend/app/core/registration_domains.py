"""Apply the configured domain allowlist to both user registration paths."""

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import User

SAMPLE_DOMAINS = {
    "example.co.jp",
    "example.com",
    "example.net",
    "example.org",
    "localhost",
    "test.local",
}
FREE_EMAIL_DOMAINS = {
    "gmail.com",
    "googlemail.com",
    "yahoo.co.jp",
    "yahoo.com",
    "icloud.com",
    "me.com",
    "mac.com",
    "outlook.jp",
    "outlook.com",
    "hotmail.com",
    "hotmail.co.jp",
    "live.jp",
    "live.com",
    "msn.com",
}
NON_CORPORATE_DOMAINS = SAMPLE_DOMAINS | FREE_EMAIL_DOMAINS


def inferred_user_domains(db: Session | None) -> list[str]:
    """DB内の有効な利用者のメールアドレスから法人・組織ドメインを優先して取り出す。"""
    if db is None:
        return []
    corporate: list[str] = []
    counts: dict[str, int] = {}
    rows = db.scalars(
        select(User.login_id)
        .where(User.deleted_at.is_(None))
        .order_by((User.role != "admin").asc(), User.user_id.asc())
    ).all()
    for login_id in rows:
        if "@" not in login_id:
            continue
        domain = login_id.rsplit("@", 1)[-1].strip().lower()
        if not domain or domain in NON_CORPORATE_DOMAINS:
            continue
        counts[domain] = counts.get(domain, 0) + 1
        if domain not in corporate:
            corporate.append(domain)
    return sorted(corporate, key=lambda d: (-counts[d], corporate.index(d)))


def effective_registration_domains(db: Session | None = None) -> list[str]:
    """設定された許可ドメインを返す。未設定（または見本値・フリーメールのみ）の場合は既存ユーザの法人ドメインから補う。"""
    configured = [d.strip().lower() for d in settings.registration_allowed_domains if d.strip()]
    corporate_configured = [d for d in configured if d not in NON_CORPORATE_DOMAINS]
    if corporate_configured:
        return configured
    inferred = inferred_user_domains(db)
    if inferred:
        return list(dict.fromkeys([*inferred, *configured]))
    return configured


def default_email_suffix(db: Session | None = None) -> str | None:
    """ログイン・登録のメール欄に最初から入れる「@ドメイン」を返す。

    .env.example の見本値やフリーメールのみ、または未設定のときは、
    DB内の既存利用者の法人ドメインがあればそれを返し、なければ設定値（見本値・フリーメールを除く）または None（空欄）にする。
    """
    configured = [d.strip().lower() for d in settings.registration_allowed_domains if d.strip()]
    corporate_configured = [d for d in configured if d not in NON_CORPORATE_DOMAINS]
    if corporate_configured:
        return f"@{corporate_configured[0]}"
    inferred = inferred_user_domains(db)
    if inferred:
        return f"@{inferred[0]}"
    non_sample = [d for d in configured if d not in SAMPLE_DOMAINS and d not in FREE_EMAIL_DOMAINS]
    if non_sample:
        return f"@{non_sample[0]}"
    return None


def require_registration_domain(email: str, db: Session | None = None) -> None:
    domains = effective_registration_domains(db)
    if not domains:
        raise HTTPException(503, "新規登録の受付が設定されていません。管理者に連絡してください。")
    if email.rsplit("@", 1)[-1] not in domains:
        raise HTTPException(
            403, "このドメインでは新規登録できません。会社指定のメールアドレスを使用してください。"
        )
