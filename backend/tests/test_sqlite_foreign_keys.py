"""SQLiteの外部キー制約が接続ごとに有効となることを実DB上で検証。"""

from unittest.mock import Mock

import pytest
from sqlalchemy import Column, ForeignKey, Integer, MetaData, Table, create_engine, select, text
from sqlalchemy.exc import IntegrityError

from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys


def test_sqlite_foreign_keys_enabled_on_each_connection() -> None:
    engine = create_engine("sqlite:///:memory:")
    enable_sqlite_foreign_keys(engine)
    with engine.connect() as connection:
        assert connection.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
    engine.dispose()


def test_sqlite_cascade_and_set_null_actually_work() -> None:
    engine = create_engine("sqlite:///:memory:")
    enable_sqlite_foreign_keys(engine)
    meta = MetaData()
    parent = Table("parent", meta, Column("id", Integer, primary_key=True))
    cascade = Table(
        "child_cascade",
        meta,
        Column("id", Integer, primary_key=True),
        Column("parent_id", Integer, ForeignKey("parent.id", ondelete="CASCADE"), nullable=False),
    )
    set_null = Table(
        "child_set_null",
        meta,
        Column("id", Integer, primary_key=True),
        Column("parent_id", Integer, ForeignKey("parent.id", ondelete="SET NULL"), nullable=True),
    )
    meta.create_all(engine)

    with engine.begin() as connection:
        connection.execute(parent.insert().values(id=1))
        connection.execute(cascade.insert().values(id=100, parent_id=1))
        connection.execute(set_null.insert().values(id=200, parent_id=1))
        connection.execute(parent.delete().where(parent.c.id == 1))
        assert connection.execute(select(cascade.c.id)).all() == []
        assert connection.execute(select(set_null.c.parent_id)).scalar_one() is None

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(cascade.insert().values(id=101, parent_id=999))
    engine.dispose()


def test_postgresql_does_not_register_sqlite_listener() -> None:
    fake_engine = Mock()
    fake_engine.dialect.name = "postgresql"
    enable_sqlite_foreign_keys(fake_engine)  # PostgreSQLにPRAGMAを実行しない
    fake_engine.assert_not_called()
