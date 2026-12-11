from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

# 制約に決まった規則で名前を付ける。名前がないと、Alembic で SQLite の制約を
# 変更・削除するときに対象を指定できないため。
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """全テーブルのモデルが継承する土台。"""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)
