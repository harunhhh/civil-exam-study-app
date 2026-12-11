from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool

import app.models  # noqa: F401  全モデルを読み込み、Base.metadata にテーブルを登録する
from app.db.base import Base
from app.db.database_url import get_database_url

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# autogenerate で、このモデルの定義と DB を比べて差分を作る
target_metadata = Base.metadata

# SQLite は ALTER TABLE でできることが少ない。列や制約を変えるときは
# 「テーブルを作り直してデータを移す」方式（batch モード）を使う
RENDER_AS_BATCH = True


def run_migrations_offline() -> None:
    """DB に接続せず、実行する SQL を出力する（alembic upgrade --sql）。"""
    context.configure(
        url=get_database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=RENDER_AS_BATCH,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """DB に接続してマイグレーションを実行する。

    API の接続（app.db.session.get_engine）とは別の、外部キーを無効にした接続で動かす。
    SQLite の batch モードはテーブルを作り直し、最後に古いテーブルを DROP する。
    外部キーが有効だとこの DROP で CASCADE が動き、写し終えたはずの子テーブル
    （解答履歴・解説など）の行が消えてしまうため。
    API の接続は外部キーが有効なままなので、普段の削除では CASCADE などが効く。
    """
    connectable = create_engine(
        get_database_url(), poolclass=pool.NullPool, connect_args={"timeout": 5}
    )

    with connectable.connect() as connection:
        # PRAGMA foreign_keys はトランザクションの中では効かないので、始まる前に実行して確定させる
        connection.exec_driver_sql("PRAGMA foreign_keys = OFF")
        connection.commit()

        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=RENDER_AS_BATCH,
        )

        with context.begin_transaction():
            context.run_migrations()

        # 外部キーを無効にしている間に、親のいない子の行ができていないか確かめる
        problems = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()

    connectable.dispose()
    if problems:
        tables = sorted({row[0] for row in problems})
        raise RuntimeError(
            f"マイグレーション後に、親のいない行が {len(problems)} 件見つかりました"
            f"（テーブル: {', '.join(tables)}）。マイグレーションの内容を確認してください。"
        )


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
