"""DBを変更せず、APIが処理を受けられる構造か確認する。"""

from pathlib import Path

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect

import app.models  # noqa: F401 -- Base.metadata に全モデルを登録する
from app.db.base import Base


def schema_ready(connection) -> bool:
    """必要なテーブル・列とAlembicリビジョンが揃っているか読み取りだけで確認する。"""
    inspector = inspect(connection)
    tables = set(inspector.get_table_names())
    if not set(Base.metadata.tables) <= tables:
        return False
    for name, table in Base.metadata.tables.items():
        columns = {column["name"] for column in inspector.get_columns(name)}
        if not set(table.columns.keys()) <= columns:
            return False
    configuration = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))
    expected = set(ScriptDirectory.from_config(configuration).get_heads())
    actual = set(MigrationContext.configure(connection).get_current_heads())
    return actual == expected
