import sys
from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models import User
from scripts import unlock_user


@pytest.fixture
def engine(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path / 'unlock.db'}")
    Base.metadata.create_all(engine)
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.add_all(
            [
                User(login_id="a1@example.com", name="管理者1", role="admin", password_hash="x"),
                User(login_id="a2@example.com", name="管理者2", role="admin", password_hash="x"),
                User(login_id="l1@example.com", name="学習者1", role="learner", password_hash="x"),
            ]
        )
        db.flush()
        for user in db.scalars(select(User)):
            user.locked_at = now
            user.failed_login_count = 3
        db.commit()
    monkeypatch.setattr(unlock_user, "get_engine", lambda: engine)
    yield engine
    engine.dispose()


def run(monkeypatch, *args):
    monkeypatch.setattr(sys, "argv", ["unlock_user", *args])
    unlock_user.main()


def locked(engine):
    with Session(engine) as db:
        return sorted(u.login_id for u in db.scalars(select(User)) if u.locked_at is not None)


def test_unlock_all_admins_keeps_learners_locked(engine, monkeypatch, capsys):
    run(monkeypatch, "--all-admins")
    assert locked(engine) == ["l1@example.com"]
    assert "管理者1" in capsys.readouterr().out
    with Session(engine) as db:
        admin = db.scalar(select(User).where(User.login_id == "a1@example.com"))
        assert admin.failed_login_count == 0


def test_unlock_one_user_by_email(engine, monkeypatch, capsys):
    run(monkeypatch, "--email", "L1@example.com")
    assert locked(engine) == ["a1@example.com", "a2@example.com"]
    run(monkeypatch, "--email", "l1@example.com")
    assert "見つかりませんでした" in capsys.readouterr().out
