"""新規の使い捨てSQLiteで既存お知らせを維持するupgrade/downgradeを確認。"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import create_engine, inspect, text

from app.core.config import settings


def test_announcement_progress_migration_preserves_existing_records(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'migration.db'}"
    monkeypatch.setenv("SHIKAKU_DATABASE_URL", url)
    monkeypatch.setattr(settings, "database_url", SecretStr(url))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "c4f8a1e2b567")
    engine = create_engine(url)
    with engine.begin() as db:
        db.execute(
            text(
                "INSERT INTO announcements (announcement_id,title,content,target_audience,created_at) VALUES (1,'既存のお知らせ','保持する本文','all','2026-10-27 00:00:00')"
            )
        )
    command.upgrade(config, "d5a9b2c3e678")
    with engine.connect() as db:
        assert db.execute(
            text(
                "SELECT title,content,learning_tracking_enabled FROM announcements WHERE announcement_id=1"
            )
        ).one() == ("既存のお知らせ", "保持する本文", 0)
        assert "announcement_recipients" in inspect(db).get_table_names()
        assert db.execute(text("SELECT COUNT(*) FROM announcement_recipients")).scalar() == 0
    command.downgrade(config, "c4f8a1e2b567")
    with engine.connect() as db:
        assert db.execute(
            text("SELECT title,content FROM announcements WHERE announcement_id=1")
        ).one() == ("既存のお知らせ", "保持する本文")
        assert "announcement_learning_runs" not in inspect(db).get_table_names()
    engine.dispose()
