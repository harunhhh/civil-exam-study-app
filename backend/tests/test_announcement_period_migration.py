"""既存のお知らせ・チェック・提出履歴を期間/復元の移行で保持する。"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import create_engine, inspect, text

from app.core.config import settings


def test_period_upgrade_and_downgrade_keep_existing_history(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'period.db'}"
    monkeypatch.setattr(settings, "database_url", SecretStr(url))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "d5a9b2c3e678")
    engine = create_engine(url)
    with engine.begin() as db:
        db.execute(
            text(
                "INSERT INTO users (user_id,login_id,name,role,password_hash) VALUES (1,'fixture@example.com','架空','learner','not-a-login-hash')"
            )
        )
        db.execute(
            text(
                "INSERT INTO announcements (announcement_id,title,content,target_audience,created_at,expires_at,learning_tracking_enabled) VALUES (1,'既存のお知らせ','保持する本文','all','2030-01-01 00:00:00','2030-02-01 00:00:00',1)"
            )
        )
        db.execute(
            text(
                "INSERT INTO announcement_checks (announcement_id,user_id,checked_at,check_method) VALUES (1,1,'2030-01-01 00:01:00','auto')"
            )
        )
        db.execute(
            text(
                "INSERT INTO announcement_recipients (recipient_id,announcement_id,user_id,name,captured_at) VALUES (1,1,1,'架空','2030-01-01 00:00:00')"
            )
        )
        db.execute(
            text(
                "INSERT INTO announcement_learning_runs (run_id,recipient_id,started_at,completed_at,answers) VALUES ('fixture-run',1,'2030-01-01 00:00:01','2030-01-01 00:01:00','{}')"
            )
        )
    command.upgrade(config, "e6b0c3d4f789")
    with engine.connect() as db:
        row = db.execute(
            text(
                "SELECT title,content,starts_at,deleted_at,published_at,version FROM announcements"
            )
        ).one()
        assert tuple(row) == (
            "既存のお知らせ",
            "保持する本文",
            None,
            None,
            "2030-01-01 00:00:00",
            1,
        )
        for name in [
            "announcement_checks",
            "announcement_recipients",
            "announcement_learning_runs",
        ]:
            assert db.execute(text(f"SELECT COUNT(*) FROM {name}")).scalar() == 1
        assert db.exec_driver_sql("PRAGMA foreign_key_check").fetchall() == []
    command.downgrade(config, "d5a9b2c3e678")
    with engine.connect() as db:
        assert "starts_at" not in {c["name"] for c in inspect(db).get_columns("announcements")}
        assert db.execute(text("SELECT title,content FROM announcements")).one() == (
            "既存のお知らせ",
            "保持する本文",
        )
        for name in [
            "announcement_checks",
            "announcement_recipients",
            "announcement_learning_runs",
        ]:
            assert db.execute(text(f"SELECT COUNT(*) FROM {name}")).scalar() == 1
    engine.dispose()
