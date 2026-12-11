"""SQLiteのファイルDBをWALモードにする。

WALでないと、書き込みの確定中は読み込みも止まり、複数の学習者が同時に解答すると
待ちが重なって「database is locked」になる（学習者50人での負荷試験で発生）。
WALにすると、読み込みは書き込みを待たない。書き込みどうしは今までどおり1つずつ。

WALにすると app.db の横に app.db-wal・app.db-shm ができる。
バックアップは scripts/backup_db.py（SQLiteのbackup機能）で取り、app.db だけをコピーしない。
"""

from sqlalchemy import event
from sqlalchemy.engine import Engine


def enable_sqlite_wal(engine: Engine) -> None:
    """Engineの新規DB-API接続時に journal_mode を WAL にする。

    WALはDBファイルに記録されるので、一度設定すれば次からもWALのまま。
    メモリDBはWALにできない（SQLiteがmemoryのまま返す）ので、何も変わらない。
    Engineが最初の接続を行う前に、この関数を呼ぶこと。
    """
    if engine.dialect.name != "sqlite":
        return

    @event.listens_for(engine, "connect")
    def _set_sqlite_wal(dbapi_connection, _connection_record) -> None:
        # トランザクションの中では journal_mode を変えられないので、
        # 外部キーの設定（sqlite_foreign_keys.py）と同じく一時的に autocommit にする
        has_autocommit = hasattr(dbapi_connection, "autocommit")
        previous_autocommit = dbapi_connection.autocommit if has_autocommit else None
        try:
            if has_autocommit:
                dbapi_connection.autocommit = True
            cursor = dbapi_connection.cursor()
            try:
                cursor.execute("PRAGMA journal_mode = WAL")
            finally:
                cursor.close()
        finally:
            if has_autocommit:
                dbapi_connection.autocommit = previous_autocommit
