"""SQLAlchemyのDBエンジンとFastAPI依存関係を管理する。"""

from collections.abc import Iterator
from functools import lru_cache

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.exc import ArgumentError, SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.database_url import get_database_url
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.db.sqlite_wal import enable_sqlite_wal


class DatabaseConfigurationError(RuntimeError):
    """DB接続設定が不正な場合に使用する。"""


def _get_validated_url() -> str:
    """DB担当の共通設定からSQLite接続先を取得する。"""
    raw_url = get_database_url()

    try:
        url = make_url(raw_url)
    except ArgumentError:
        raise DatabaseConfigurationError(
            "SHIKAKU_DATABASE_URL の形式が正しくありません。"
        ) from None

    if url.drivername not in {"sqlite", "sqlite+pysqlite"}:
        raise DatabaseConfigurationError(
            "現在のアプリはSQLiteを使用します。SHIKAKU_DATABASE_URLを確認してください。"
        )

    return raw_url


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    """SQLiteエンジンを生成し、外部キー制約とWALモードを有効にする。"""
    url = make_url(_get_validated_url())
    # メモリDBでも、FastAPIの別スレッドから同じDBにアクセスできるようにする。
    pool_options = {"poolclass": StaticPool} if url.database in {None, "", ":memory:"} else {}
    engine = create_engine(
        url,
        pool_pre_ping=True,
        # WALでも書き込みどうしは1つずつなので、同時の書き込みが重なったときに待てる時間を取る
        connect_args={"timeout": 15, "check_same_thread": False},
        **pool_options,
    )

    enable_sqlite_foreign_keys(engine)
    enable_sqlite_wal(engine)
    return engine


def get_db() -> Iterator[Session]:
    """FastAPIのDependsでDBセッションを提供する。"""
    with Session(get_engine()) as session:
        try:
            yield session
        except SQLAlchemyError:
            session.rollback()
            raise HTTPException(
                status_code=503,
                detail="DBを利用できません。接続とマイグレーションを確認してください。",
            ) from None
