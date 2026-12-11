"""機能間で共有する日時・ページング・書き込み処理。"""

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

# 大分類が決まっていない（要確認などの）問題の分野名。
# 画面は分野名を文字列として受け取るので、null ではなくこの名前を返す
UNCLASSIFIED_FIELD = "未分類"

# 編集画面を開いたあとに、ほかの人が先に同じものを保存していたときの案内
SAVE_CONFLICT_MESSAGE = (
    "ほかの人が先にこの内容を保存しました。画面を再読み込みしてから、もう一度編集してください。"
)


def check_version(record, version: int | None) -> None:
    """送られてきた更新回数が今の値と違えば409にし、同じなら保存に向けて1増やす。

    送られてこなければ比べずに1増やす（今までの画面・取り込みのため）。
    同時に保存したときは、比べた時点では同じでも、書き込み（UPDATE ... WHERE version）で
    後の方が0行になり、commit / flush が409にする。
    """
    if version is not None and version != record.version:
        raise HTTPException(409, SAVE_CONFLICT_MESSAGE)
    record.version = record.version + 1


def utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def require_restorable(deleted_at: datetime | None) -> None:
    if deleted_at is None:
        raise HTTPException(400, "削除済みの対象を指定してください。")
    # DB担当のpurge_deleted.RETENTIONと同じ365日を使う。
    if utc(deleted_at) < datetime.now(UTC) - timedelta(days=365):
        raise HTTPException(400, "削除から1年経過しているため復元できません。")


def commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(400, "同じ内容が既に存在するか、参照先が存在しません。") from None
    except StaleDataError:
        db.rollback()
        raise HTTPException(409, SAVE_CONFLICT_MESSAGE) from None


def flush(db: Session) -> None:
    """確定せずにDBへ書き込む。制約違反は commit と同じく400にする（503にしない）。"""
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(400, "同じ内容が既に存在するか、参照先が存在しません。") from None
    except StaleDataError:
        db.rollback()
        raise HTTPException(409, SAVE_CONFLICT_MESSAGE) from None


# 一覧のページ番号の上限。(page - 1) * per_page が SQLite の整数（64ビット）を超えて
# 500 になるのを防ぐ。実際のデータ量よりずっと大きい値にしてあり、超えたら 422 にする。
MAX_PAGE = 100_000


def paginate(
    db: Session, statement, page: int, per_page: int, serialize=None, *, serialize_many=None
):
    # serialize_many はページの行をまとめて受け取る。1 行ずつ SQL を出す serialize より速い
    total = db.scalar(select(func.count()).select_from(statement.order_by(None).subquery()))
    records = db.scalars(statement.offset((page - 1) * per_page).limit(per_page)).all()
    return {
        "items": (
            serialize_many(records) if serialize_many else [serialize(record) for record in records]
        ),
        "total": total,
        "page": page,
        "per_page": per_page,
    }
