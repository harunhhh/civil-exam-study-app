"""学習期間のマイグレーション：既存のユーザを変えずにテーブルを作り、downgradeで消す。"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import create_engine, inspect, text

from app.core.config import settings


def test_study_periods_migration_adds_empty_tables_and_keeps_users(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'migration.db'}"
    monkeypatch.setenv("SHIKAKU_DATABASE_URL", url)
    monkeypatch.setattr(settings, "database_url", SecretStr(url))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "d9e0f1a2b3c4")
    engine = create_engine(url)
    with engine.begin() as db:
        for user_id, role, studying in [(1, "learner", 1), (2, "learner", 0), (3, "admin", 1)]:
            db.execute(
                text(
                    "INSERT INTO users (user_id,login_id,name,role,password_hash,is_studying) "
                    "VALUES (:id,:login,'架空',:role,'not-a-login-hash',:studying)"
                ),
                {
                    "id": user_id,
                    "login": f"fixture{user_id}@example.com",
                    "role": role,
                    "studying": studying,
                },
            )
    command.upgrade(config, "e1f2a3b4c5d6")
    with engine.connect() as db:
        # 期間は作らない（次に学習の設定を保存したときに始まる）
        assert db.execute(text("SELECT COUNT(*) FROM study_periods")).scalar() == 0
        assert db.execute(text("SELECT COUNT(*) FROM study_period_changes")).scalar() == 0
        assert db.execute(text("SELECT COUNT(*) FROM users")).scalar() == 3
    command.downgrade(config, "d9e0f1a2b3c4")
    with engine.connect() as db:
        tables = inspect(db).get_table_names()
        assert "study_periods" not in tables and "study_period_changes" not in tables
