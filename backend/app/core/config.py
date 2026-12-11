"""FastAPI共通設定。秘密情報は環境変数またはローカルの .env で管理する。"""

import re
from ipaddress import ip_address
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import AliasChoices, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """環境変数名には SHIKAKU_ を使う。DB接続先は DATABASE_URL も受け付ける。"""

    app_name: str = "土木施工管理技士 学習アプリ API"
    debug: bool = False
    environment: Literal["development", "production"] = "development"
    allowed_hosts: list[str] = Field(default_factory=lambda: ["*"])
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )
    database_url: SecretStr | None = Field(
        default=None,
        validation_alias=AliasChoices("SHIKAKU_DATABASE_URL", "DATABASE_URL"),
    )
    data_dir: Path | None = None
    # 新規の利用者登録を許可するドメイン。未設定なら登録を拒否する。
    registration_allowed_domains: list[str] = Field(default_factory=list)

    # DBのバックアップ（scripts/backup_db.py）。保存先が未設定なら data/backups/ を使う。
    # DB と同じディスクだとディスクの故障には効かないので、別の場所が用意できたら変更する
    backup_dir: Path | None = None
    backup_generations: int = Field(default=6, ge=1)
    # 本番では外付け媒体を明示し、媒体上の識別ファイルと照合する。
    backup_volume_root: Path | None = None
    backup_volume_id: str | None = None
    # アプリのフォルダの外で、プログラムと一緒に保存するフォルダ（nginx の conf など）。絶対パス。
    backup_extra_dirs: list[Path] = Field(default_factory=list)

    # Cookieベースのセッション運用。期限とSecure属性は環境に合わせて設定する。
    session_ttl_seconds: int = Field(default=28800, ge=300, le=86400)
    # ログイン画面で「ログイン状態を保持する」を選んだときの期限（既定30日）。使っても延ばさない
    remember_session_ttl_seconds: int = Field(default=2592000, ge=300, le=7776000)
    session_cookie_secure: bool = False  # ローカルHTTPのみFalse。本番HTTPSは必ずTrue

    @field_validator("registration_allowed_domains")
    @classmethod
    def validate_registration_domains(cls, domains: list[str]) -> list[str]:
        normalized = []
        for value in domains:
            domain = value.strip().lower()
            if (
                len(domain) > 253
                or "." not in domain
                or any(
                    not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                    for label in domain.split(".")
                )
            ):
                raise ValueError(
                    "登録許可ドメインは@を含めず、完全なドメイン名で指定してください。"
                )
            if domain not in normalized:
                normalized.append(domain)
        return normalized

    @model_validator(mode="after")
    def validate_production(self):
        if self.environment != "production":
            return self
        if self.debug or not self.session_cookie_secure:
            raise ValueError("本番ではdebug=false、session_cookie_secure=trueが必要です。")
        if not self.allowed_hosts:
            raise ValueError("本番ではallowed_hostsを明示してください。")
        for host in self.allowed_hosts:
            if (
                host.lower() in {"localhost", "testserver"}
                or len(host) > 253
                or any(
                    not re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", label)
                    for label in host.split(".")
                )
            ):
                raise ValueError(
                    "本番のallowed_hostsには具体的なホスト名またはIPv4を指定してください。"
                )
            try:
                address = ip_address(host)
            except ValueError:
                address = None
            if address and (address.is_loopback or address.is_unspecified):
                raise ValueError("本番のallowed_hostsにはループバックを指定できません。")
        if not self.cors_origins:
            raise ValueError("本番ではcors_originsを明示してください。")
        for origin in self.cors_origins:
            try:
                parsed = urlsplit(origin)
                port = parsed.port
            except ValueError:
                raise ValueError("本番のcors_originsの形式が正しくありません。") from None
            if (
                parsed.scheme != "https"
                or parsed.hostname not in {host.lower() for host in self.allowed_hosts}
                or parsed.username is not None
                or parsed.password is not None
                or parsed.path
                or parsed.query
                or parsed.fragment
                or port == 0
            ):
                raise ValueError(
                    "本番のcors_originsにはallowed_hosts内のHTTPS Originを指定してください。"
                )
        return self

    model_config = SettingsConfigDict(
        env_prefix="SHIKAKU_",
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
