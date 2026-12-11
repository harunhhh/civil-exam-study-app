"""確認人数は本文だけ・管理者だけに返す。テスト用メモリーDBのみ使用。"""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models import Announcement, AnnouncementCheck, User
from app.schemas.auth import CurrentUser
from app.services.announcements import AnnouncementStore


def test_confirmation_counts_follow_current_audience(database_api):
    _, engine = database_api
    now = datetime.now(UTC)
    admin = CurrentUser(id=1, email="admin@example.com", role="admin")
    learner = CurrentUser(id=2, email="learner@example.com", role="learner")
    with Session(engine) as db:
        db.add_all(
            [
                User(
                    user_id=3,
                    login_id="paused@example.com",
                    name="休止",
                    role="learner",
                    password_hash="test",
                    is_studying=False,
                ),
                User(
                    user_id=4,
                    login_id="deleted@example.com",
                    name="削除",
                    role="learner",
                    password_hash="test",
                    deleted_at=now,
                ),
                User(
                    user_id=5,
                    login_id="other@example.com",
                    name="未確認",
                    role="learner",
                    password_hash="test",
                ),
            ]
        )
        notice = Announcement(
            title="連絡",
            content="本文のみ",
            target_audience="learners",
            created_at=now,
            published_at=now,
        )
        db.add(notice)
        db.flush()
        db.add_all(
            [
                AnnouncementCheck(
                    announcement_id=notice.announcement_id,
                    user_id=user_id,
                    checked_at=now,
                    check_method="manual",
                )
                for user_id in (2, 3, 4)
            ]
        )
        db.flush()
        store = AnnouncementStore(db)
        assert store.public(notice, admin, admin=True)["confirmation_counts"] == {
            "target_count": 2,
            "checked_count": 1,
        }
        assert "confirmation_counts" not in store.public(notice, learner)
        notice.target_audience = "all"
        assert store.public(notice, admin, admin=True)["confirmation_counts"] == {
            "target_count": 3,
            "checked_count": 2,
        }
        db.get(AnnouncementCheck, (notice.announcement_id, 2)).check_method = "auto"
        assert store.public(notice, admin, admin=True)["confirmation_counts"]["checked_count"] == 1


def test_linked_notice_has_no_confirmation_counts(database_api, monkeypatch):
    _, engine = database_api
    with Session(engine) as db:
        notice = Announcement(
            title="問題",
            content="解いてください",
            target_audience="learners",
            created_at=datetime.now(UTC),
        )
        db.add(notice)
        db.flush()
        store = AnnouncementStore(db)
        monkeypatch.setattr(store, "first_exam_question_ids", lambda _: [999])
        result = store.public(
            notice, CurrentUser(id=1, email="admin@example.com", role="admin"), admin=True
        )
        assert "confirmation_counts" not in result
