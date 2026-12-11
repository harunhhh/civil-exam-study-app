"""使い捨てDBだけで既存リンクの維持と巻き戻しの安全性を検証する。"""

from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import AnnouncementLearningRun, AnnouncementRecipient, User


def test_subquestion_migration_preserves_legacy_and_refuses_lossy_downgrade(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'notice-migration.db'}"
    monkeypatch.setenv("SHIKAKU_DATABASE_URL", url)
    monkeypatch.setattr(settings, "database_url", SecretStr(url))
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "b7c8d9e0f1a2")
    engine = create_engine(url)
    with engine.begin() as db:
        db.execute(
            text(
                "INSERT INTO announcements (announcement_id,title,content,target_audience,created_at) VALUES (1,'legacy','keep','all','2026-11-06')"
            )
        )
        db.execute(
            text(
                "INSERT INTO questions (question_id,grade,year,number,field_id,text,question_type) VALUES (1,2,2026,1,1,'question','fill_in')"
            )
        )
        db.execute(
            text(
                "INSERT INTO announcement_questions (announcement_id,question_id,order_num) VALUES (1,1,2)"
            )
        )
    run_id = str(uuid4())
    now = datetime.now(UTC)
    original_answers = {
        "0": {
            "question": {"question_id": 1, "text": "配信当時の本文"},
            "answers": {"1": "旧解答"},
            "results": [{"blank_id": 1, "is_correct": True}],
        }
    }
    with Session(engine) as db:
        db.add(
            User(
                user_id=1,
                login_id="legacy@example.com",
                name="旧対象者",
                role="learner",
                password_hash="test-only-password-hash",
            )
        )
        db.flush()
        db.add(
            AnnouncementRecipient(
                recipient_id=1, announcement_id=1, user_id=1, name="配信時の氏名", captured_at=now
            )
        )
        db.flush()
        db.add(
            AnnouncementLearningRun(
                run_id=run_id,
                recipient_id=1,
                started_at=now,
                completed_at=now,
                answers=original_answers,
            )
        )
        db.commit()
    command.upgrade(config, "c8d9e0f1a2b3")
    with Session(engine) as db:
        assert db.get(AnnouncementLearningRun, run_id).answers == original_answers
        assert db.get(AnnouncementRecipient, 1).name == "配信時の氏名"
    with engine.begin() as db:
        assert db.execute(
            text("SELECT question_id,order_num,sub_question_ids FROM announcement_questions")
        ).one() == (1, 2, None)
        db.execute(text("UPDATE announcement_questions SET sub_question_ids='[101]'"))
    with pytest.raises(RuntimeError, match="小問配信"):
        command.downgrade(config, "b7c8d9e0f1a2")
    with engine.begin() as db:
        assert (
            db.execute(text("SELECT sub_question_ids FROM announcement_questions")).scalar()
            == "[101]"
        )
        db.execute(text("UPDATE announcement_questions SET sub_question_ids=NULL"))
    command.downgrade(config, "b7c8d9e0f1a2")
    with engine.connect() as db:
        assert db.execute(
            text("SELECT question_id,order_num FROM announcement_questions")
        ).one() == (1, 2)
        assert db.execute(text("PRAGMA foreign_key_check")).fetchall() == []
    with Session(engine) as db:
        assert db.get(AnnouncementLearningRun, run_id).answers == original_answers
    engine.dispose()
