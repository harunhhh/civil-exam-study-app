"""DBが用意できた後に、テーブルを変更せず疎通確認する。"""

import argparse
import sys

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.db.readiness import schema_ready
from app.db.session import DatabaseConfigurationError, get_engine


def main(*, check_schema: bool = False) -> int:
    """接続成功=0、接続失敗=1、設定不正=2。既存のデータ・テーブルは変更しない。"""
    try:
        with get_engine().connect() as connection:
            value = connection.execute(text("SELECT 1")).scalar_one()
            foreign_keys = connection.execute(text("PRAGMA foreign_keys")).scalar_one()
            ready = schema_ready(connection) if check_schema else True
        if value != 1:
            print("DB接続結果が想定外です。", file=sys.stderr)
            return 1
        if foreign_keys != 1:
            print("SQLiteの外部キー制約が有効になっていません。", file=sys.stderr)
            return 1
        if not ready:
            print(
                "DB接続はできましたが、必要なテーブル・列またはマイグレーションが未準備です。"
                "DB担当と接続先・適用する変更を確認してください。自動更新は行っていません。",
                file=sys.stderr,
            )
            return 1
    except DatabaseConfigurationError as error:
        # 例外には実際の接続文字列を含めない。
        print(f"設定エラー: {error}", file=sys.stderr)
        return 2
    except (SQLAlchemyError, OSError):
        # 接続先・パスワードなどを含む例外をそのまま出力しない。
        print(
            "DB接続に失敗しました。SHIKAKU_DATABASE_URL、SQLiteファイルの保存先と"
            "アクセス権を確認してください。",
            file=sys.stderr,
        )
        return 1
    else:
        print("SQLite接続成功: SELECT 1 -> 1 / foreign_keys -> 1")
        if check_schema:
            print("DB構造確認成功: 必要なテーブル・列 / Alembic head")
        return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--schema", action="store_true", help="必要なテーブル・列・マイグレーションも確認する"
    )
    raise SystemExit(main(check_schema=parser.parse_args().schema))
