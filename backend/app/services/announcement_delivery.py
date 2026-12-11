"""予約を最初の公開処理で一度だけ確定する。表示期間はUTCで半開区間。"""

from datetime import UTC, datetime

from sqlalchemy import select, update

from app.models import Announcement
from app.services.database import commit, utc


def display_status(item, now):
    if item.deleted_at is not None:
        return "deleted"
    if item.starts_at is not None and utc(item.starts_at) > now:
        return "scheduled"
    if item.expires_at is not None and utc(item.expires_at) <= now:
        return "expired"
    return "published"


def publish_due(db, now=None, notice_id=None):
    from app.services.announcement_learning import capture_recipients

    now = now or datetime.now(UTC)
    conditions = [
        Announcement.published_at.is_(None),
        Announcement.deleted_at.is_(None),
        Announcement.starts_at.is_not(None),
        Announcement.starts_at <= now,
        (Announcement.expires_at.is_(None) | (Announcement.expires_at > now)),
    ]
    if notice_id is not None:
        conditions.append(Announcement.announcement_id == notice_id)
    ids = list(db.scalars(select(Announcement.announcement_id).where(*conditions)))
    changed = False
    for item_id in ids:
        # SQLiteの書込みロック下で未配信の行だけをclaimする。並行読込でも二重作成しない。
        result = db.execute(
            update(Announcement)
            .where(*conditions, Announcement.announcement_id == item_id)
            .values(published_at=now)
            .execution_options(synchronize_session=False)
        )
        if result.rowcount:
            item = db.get(Announcement, item_id, populate_existing=True)
            capture_recipients(db, item, now)
            changed = True
    if changed:
        commit(db)
