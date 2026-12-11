"""予約の境界・対象確定・削除復元と履歴保持を架空SQLiteで検証。"""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier

import pytest
from conftest import login_as
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session
from test_announcement_learning_progress import finish, practice, seed_notice

from app.db.base import Base
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.models import (
    Announcement,
    AnnouncementCheck,
    AnnouncementLearningRun,
    AnnouncementRecipient,
    User,
)
from app.services import announcement_delivery, announcement_learning, announcements
from app.services.announcement_delivery import publish_due

H = {"Origin": "http://testserver"}


@pytest.fixture
def clock(monkeypatch):
    point = [datetime(2030, 1, 1, tzinfo=UTC)]

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return point[0].astimezone(tz) if tz else point[0].replace(tzinfo=None)

    for module in [announcements, announcement_delivery, announcement_learning]:
        monkeypatch.setattr(module, "datetime", Clock)
    return point


def create(client, starts=None, ends=None, links=None):
    response = client.post(
        "/api/admin/announcements",
        json={
            "title": "架空の予約",
            "content": "予約本文",
            "target_audience": "all",
            "question_ids": links or [],
            "starts_at": starts.isoformat() if starts else None,
            "expires_at": ends.isoformat() if ends else None,
        },
        headers=H,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_period_boundaries_and_timezone_validation(database_api, clock):
    client, _ = database_api
    login_as(client)
    start = clock[0] + timedelta(hours=1)
    end = start + timedelta(hours=1)
    row = create(client, start, end)
    notice = row["announcement_id"]
    assert row["status"] == "scheduled" and row["published_at"] is None
    login_as(client, "learner")
    assert client.get("/api/announcements").json()["items"] == []
    assert (
        client.put(
            f"/api/announcements/{notice}/check", json={"checked": True}, headers=H
        ).status_code
        == 404
    )
    clock[0] = start - timedelta(microseconds=1)
    assert client.get("/api/announcements").json()["items"] == []
    clock[0] = start
    data = client.get("/api/announcements").json()["items"]
    assert data[0]["announcement_id"] == notice and data[0]["status"] == "published"
    clock[0] = end
    assert client.get("/api/announcements").json()["items"] == []
    assert client.get(f"/api/announcements/{notice}/practice").status_code == 404
    login_as(client)
    for values in [
        {"starts_at": "2030-01-01T12:00:00"},
        {"starts_at": end.isoformat(), "expires_at": start.isoformat()},
        {"expires_at": clock[0].isoformat()},
    ]:
        response = client.post(
            "/api/admin/announcements",
            json={"title": "架空", "content": "架空", **values},
            headers=H,
        )
        assert response.status_code == 422


def test_admin_list_moves_notice_to_ended_one_day_after_expiry(database_api, clock):
    client, _ = database_api
    login_as(client)
    end = clock[0] + timedelta(hours=1)
    expiring = create(client, ends=end)["announcement_id"]
    forever = create(client)["announcement_id"]

    def ids(query=""):
        return {
            item["announcement_id"]
            for item in client.get(f"/api/admin/announcements{query}").json()["items"]
        }

    # 表示終了の直後は「終了」の印が付くが、まだ公開中の一覧に残る
    clock[0] = end + timedelta(days=1) - timedelta(microseconds=1)
    assert ids("?ended=false") == {expiring, forever}
    assert ids("?ended=true") == set()
    clock[0] = end + timedelta(days=1)
    assert ids("?ended=false") == {forever}
    assert ids("?ended=true") == {expiring}
    # ended を付けないときは今までどおり全部、削除済みの一覧は変わらない
    assert ids() == {expiring, forever}
    assert ids("?deleted=true&ended=true") == set()


def test_reserved_targets_are_captured_on_first_due_publication_only(database_api, clock):
    client, engine = database_api
    seed_notice(client, engine)
    start = clock[0] + timedelta(hours=1)
    row = create(client, start, start + timedelta(hours=1), [1, 2])
    notice = row["announcement_id"]
    initial = client.get(f"/api/admin/announcements/{notice}/learning-progress").json()
    assert initial["tracking_status"] == "scheduled" and initial["target_count"] is None
    with Session(engine) as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(AnnouncementRecipient)
                .where(AnnouncementRecipient.announcement_id == notice)
            )
            == 0
        )
        db.get(User, 2).is_studying = False
        db.get(User, 3).is_studying = True
        db.get(User, 4).is_studying = False
        db.commit()
    clock[0] = start
    login_as(client, "learner")
    assert any(
        n["announcement_id"] == notice for n in client.get("/api/announcements").json()["items"]
    )
    with Session(engine) as db:
        assert list(
            db.scalars(
                select(AnnouncementRecipient.user_id).where(
                    AnnouncementRecipient.announcement_id == notice
                )
            )
        ) == [3]
        db.get(User, 2).is_studying = True
        db.commit()
        publish_due(db, clock[0])
        publish_due(db, clock[0])
    login_as(client)
    after = client.get(f"/api/admin/announcements/{notice}/learning-progress").json()
    assert (
        after["tracking_status"] == "tracked"
        and after["target_count"] == 1
        and after["items"][0]["user_id"] == 3
    )


def test_soft_delete_restore_preserves_checks_targets_and_submitted_answers(database_api, clock):
    client, engine = database_api
    notice = seed_notice(client, engine)
    login_as(client, "learner")
    state = finish(client, practice(client, notice))
    run = state["session_id"]
    assert (
        client.put(
            f"/api/announcements/{notice}/check", json={"checked": True}, headers=H
        ).status_code
        == 200
    )
    login_as(client)
    before = client.get(f"/api/admin/announcements/{notice}/learning-progress").json()
    assert before["completed_count"] == 1
    assert (
        client.delete(f"/api/admin/announcements/{notice}?version=1", headers=H).status_code == 204
    )
    assert client.get("/api/admin/announcements").json()["items"] == []
    trash = client.get("/api/admin/announcements?deleted=true").json()["items"]
    assert trash[0]["status"] == "deleted" and trash[0]["version"] == 2
    login_as(client, "learner")
    assert client.get("/api/announcements").json()["items"] == []
    for method, path, body in [
        ("PUT", f"/api/announcements/{notice}/check", {"checked": False}),
        ("POST", f"/api/announcements/{notice}/practice", None),
        ("GET", f"/api/announcements/{notice}/practice", None),
    ]:
        assert client.request(method, path, json=body, headers=H).status_code == 404
    assert (
        client.post(
            f"/api/admin/announcements/{notice}/restore", json={"version": 2}, headers=H
        ).status_code
        == 403
    )
    login_as(client)
    restored = client.post(
        f"/api/admin/announcements/{notice}/restore", json={"version": 2}, headers=H
    )
    assert (
        restored.status_code == 200
        and restored.json()["version"] == 3
        and restored.json()["deleted_at"] is None
    )
    assert (
        client.get(f"/api/admin/announcements/{notice}/learning-progress").json()["completed_count"]
        == 1
    )
    assert client.get(f"/api/admin/announcements/{notice}/learning-runs/{run}").status_code == 200
    with Session(engine) as db:
        assert db.get(AnnouncementCheck, (notice, 2)) is not None
        assert db.get(AnnouncementLearningRun, run) is not None
        assert (
            db.scalar(
                select(func.count())
                .select_from(AnnouncementRecipient)
                .where(AnnouncementRecipient.announcement_id == notice)
            )
            == before["target_count"]
        )
    assert (
        client.post(
            f"/api/admin/announcements/{notice}/restore", json={"version": 3}, headers=H
        ).status_code
        == 400
    )


def test_mutations_require_admin_and_trusted_origin(database_api, clock):
    client, _ = database_api
    login_as(client)
    row = create(client)
    notice = row["announcement_id"]
    for method, path, body in [
        ("DELETE", f"/api/admin/announcements/{notice}?version=1", None),
        ("POST", f"/api/admin/announcements/{notice}/restore", {"version": 1}),
    ]:
        assert (
            client.request(
                method, path, json=body, headers={"Origin": "https://untrusted.invalid"}
            ).status_code
            == 403
        )
    login_as(client, "learner")
    assert client.get("/api/admin/announcements?deleted=true").status_code == 403
    assert (
        client.delete(f"/api/admin/announcements/{notice}?version=1", headers=H).status_code == 403
    )


def test_parallel_first_publication_creates_one_recipient_set(tmp_path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'parallel.db'}",
        connect_args={"check_same_thread": False, "timeout": 10},
    )
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.add(
            User(
                user_id=1,
                login_id="fixture@example.com",
                name="架空",
                role="learner",
                is_studying=True,
                password_hash="not-a-login-hash",
            )
        )
        db.add(
            Announcement(
                announcement_id=1,
                title="架空",
                content="架空",
                created_at=now,
                starts_at=now - timedelta(seconds=1),
                learning_tracking_enabled=True,
                published_at=None,
            )
        )
        db.commit()
    barrier = Barrier(2)

    def run():
        with Session(engine) as db:
            barrier.wait(timeout=5)
            publish_due(db, now)

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(lambda _: run(), range(2)))
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnnouncementRecipient)) == 1
    engine.dispose()


def test_api_normalizes_timezone_offsets_before_sqlite_storage(database_api, clock):
    client, engine = database_api
    login_as(client)
    response = client.post(
        "/api/admin/announcements",
        json={
            "title": "日本時間の予約",
            "content": "架空",
            "starts_at": "2030-01-01T10:00:00+09:00",
            "expires_at": "2030-01-01T12:00:00+09:00",
        },
        headers=H,
    )
    assert response.status_code == 201, response.text
    with Session(engine) as db:
        row = db.get(Announcement, response.json()["announcement_id"])
        assert row.starts_at.replace(tzinfo=UTC) == clock[0] + timedelta(hours=1)
        assert row.expires_at.replace(tzinfo=UTC) == clock[0] + timedelta(hours=3)
