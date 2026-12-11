"""SQLiteを使う場合だけ外部キー制約を接続ごとに有効化する。"""

from sqlalchemy import event
from sqlalchemy.engine import Engine


def enable_sqlite_foreign_keys(engine: Engine) -> None:
    """Engineの新規DB-API接続時に SQLite の foreign_keys を ON にする。

    PostgreSQLではPRAGMAは無効なのでリスナーを登録しない。
    Engineが最初の接続を行う前に、この関数を呼ぶこと。
    """
    if engine.dialect.name != "sqlite":
        return

    @event.listens_for(engine, "connect")
    def _set_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
        # sqlite3の新しいtransaction制御方式でもPRAGMAを有効にするため、
        # autocommitプロパティがある場合は一時的にTrueにして戻す。
        has_autocommit = hasattr(dbapi_connection, "autocommit")
        previous_autocommit = dbapi_connection.autocommit if has_autocommit else None
        try:
            if has_autocommit:
                dbapi_connection.autocommit = True
            cursor = dbapi_connection.cursor()
            try:
                cursor.execute("PRAGMA foreign_keys = ON")
            finally:
                cursor.close()
        finally:
            if has_autocommit:
                dbapi_connection.autocommit = previous_autocommit
