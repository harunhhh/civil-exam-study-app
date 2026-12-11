from pathlib import Path

from app.core.config import settings

# リポジトリ直下の data/（Git に入れない）。backend/app/db/ から3つ上
DATA_DIR = settings.data_dir or Path(__file__).resolve().parents[3] / "data"


def get_database_url() -> str:
    """DB の接続先を返す。

    環境変数または backend/.env の SHIKAKU_DATABASE_URL（DATABASE_URL も可）があればそれを使い、
    なければ data/app.db を使う。カレントディレクトリには依存しない。
    Alembic と API の DB 接続で同じ関数を使い、接続先がずれないようにする。
    """
    configured_url = settings.database_url
    if configured_url is not None and configured_url.get_secret_value().strip():
        return configured_url.get_secret_value().strip()
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(DATA_DIR / 'app.db').as_posix()}"
