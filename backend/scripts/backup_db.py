"""SQLiteのDB全体と、問題・解答・別解・編集履歴が参照する画像、プログラム一式を同じ世代へ保存する。

毎日1回動かす想定（Windows のタスクスケジューラ。設定は docs/design/db.md）。
取るかどうかはこのスクリプトが判断する。

- 前回のバックアップから2か月以上たっていたら取る
- 試験日の翌日に取る。HDD未接続等で失敗した場合は、その後の定期実行で再試行する
- 新しく取ったら、古いものを消して最新の6世代（SHIKAKU_BACKUP_GENERATIONS）だけ残す

backend/ で次のように実行する。

    python -m scripts.backup_db            # 必要なときだけ取る（定期実行用）
    python -m scripts.backup_db --force    # 今すぐ取る（保守作業や大量取り込みの前など）
    python -m scripts.backup_db --dry-run  # 取るかどうかの判断だけ表示する
    python -m scripts.backup_db --verify 世代フォルダ  # DB・画像・プログラムの検証（書き込みなし）

プログラム一式はリポジトリ直下のフォルダ（.venv・.git・キャッシュ・data/ を除く）と、
SHIKAKU_BACKUP_EXTRA_DIRS で指定したフォルダ。
"""

import argparse
import shutil
import sqlite3
import sys
from datetime import UTC, date, datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.db.database_url import DATA_DIR, get_database_url
from app.models import ExamDate
from scripts.backup_bundle import (
    backup_lock,
    create_bundle,
    is_bundle,
    is_program_entry,
    linked,
    validate_destination,
    verify_bundle,
)

# 日本時間。日本には夏時間がないので固定の +9 時間でよい
# （Windows の Python は tzdata がないと ZoneInfo("Asia/Tokyo") を使えないため）
JST = timezone(timedelta(hours=9))
INTERVAL_MONTHS = 2
FILE_PREFIX = "app-"
FILE_SUFFIX = ".db"
TIME_FORMAT = "%Y%m%d-%H%M%S"


def backup_dir() -> Path:
    return settings.backup_dir or DATA_DIR / "backups"


def source_db_path() -> Path:
    url = make_url(get_database_url())
    if url.drivername != "sqlite" or not url.database or url.database == ":memory:":
        raise RuntimeError("バックアップできるのは SQLite のファイルの DB だけです。")
    return Path(url.database)


def list_backups(directory: Path) -> list[tuple[datetime, Path]]:
    """バックアップを古い順に返す。日時はファイル名から読む（ファイルの更新日時はコピーで変わるため）。"""
    found = []
    if not directory.exists():
        return found
    for path in directory.iterdir():
        if linked(path) or not path.name.startswith(FILE_PREFIX):
            continue
        if path.is_file() and path.suffix == FILE_SUFFIX:
            stamp = path.name[len(FILE_PREFIX) : -len(FILE_SUFFIX)]
        elif path.is_dir() and is_bundle(path):
            stamp = path.name[len(FILE_PREFIX) :]
        else:
            continue
        try:
            taken_at = datetime.strptime(stamp, TIME_FORMAT).replace(tzinfo=JST)
        except ValueError:
            continue  # 名前の形が違うファイルは対象外（手で置いたものを消さないため）
        found.append((taken_at, path))
    return sorted(found)


def add_months(d: date, months: int) -> date:
    """月を足す。足した先の月に同じ日がなければ月末にする（例：12/31 + 2か月 → 2/28）。"""
    month_index = d.month - 1 + months
    year, month = d.year + month_index // 12, month_index % 12 + 1
    for day in range(d.day, 27, -1):
        try:
            return date(year, month, day)
        except ValueError:
            continue
    return date(year, month, d.day)


def exam_since_backup(db_path: Path, last: date, today: date) -> bool:
    engine = create_engine(f"sqlite:///{db_path.as_posix()}")
    try:
        with engine.connect() as conn:
            found = conn.scalar(
                select(ExamDate.exam_date_id)
                .where(ExamDate.exam_date >= last, ExamDate.exam_date < today)
                .limit(1)
            )
    finally:
        engine.dispose()
    return found is not None


def backup_reason(db_path: Path, directory: Path, now: datetime) -> str | None:
    """バックアップを取る理由を返す。取らなくてよければ None。"""
    today = now.astimezone(JST).date()
    backups = list_backups(directory)
    if not backups:
        return "まだバックアップがない"
    last = backups[-1][0].date()
    if today >= add_months(last, INTERVAL_MONTHS):
        return f"前回（{last}）から{INTERVAL_MONTHS}か月以上たった"
    if exam_since_backup(db_path, last, today):
        return "前回の保存以降に試験日を過ぎた（試験翌日または未保存分の再試行）"
    return None


def take_backup(db_path: Path, directory: Path, now: datetime) -> Path:
    """DB全体・参照画像・プログラム一式・ハッシュを検証し、一つの完成世代として公開する。"""
    final = directory / f"{FILE_PREFIX}{now.astimezone(JST).strftime(TIME_FORMAT)}"
    return create_bundle(db_path, directory, final, now.astimezone(JST))


def remove_old_backups(directory: Path, keep: int) -> list[Path]:
    removed = []
    for _, path in list_backups(directory)[:-keep]:
        if path.is_dir():
            shutil.rmtree(path)
        else:
            path.unlink()
        removed.append(path)
    return removed


def run(
    *,
    force: bool = False,
    dry_run: bool = False,
    require_volume: bool = False,
    now: datetime | None = None,
) -> int:
    now = now or datetime.now(UTC)
    try:
        db_path = source_db_path()
        directory = backup_dir()
        if not db_path.is_file():
            raise RuntimeError(f"DB ファイルがありません: {db_path}")
        validate_destination(db_path, directory, require_volume=require_volume)
        if dry_run:
            reason = "手動で実行（--force）" if force else backup_reason(db_path, directory, now)
            print(
                f"書き込みなしの判定: {reason or '保存は不要'}。DB: {db_path} / 保存先: {directory}"
            )
            return 0
        directory.mkdir(parents=True, exist_ok=True)
        with backup_lock(directory):
            validate_destination(db_path, directory, require_volume=require_volume)
            reason = "手動で実行（--force）" if force else backup_reason(db_path, directory, now)
            if reason is None:
                print("バックアップは不要です（2か月未満で、保存対象の試験日もありません）。")
                return 0
            path = take_backup(db_path, directory, now)
            print(f"DB全体・画像・プログラムを保存・検証しました: {path}（理由: {reason}）")
            try:
                validate_destination(db_path, directory, require_volume=require_volume)
                removed = remove_old_backups(directory, settings.backup_generations)
            except (OSError, RuntimeError) as error:
                print(f"保存済みですが古い世代の整理に失敗しました: {error}", file=sys.stderr)
                return 1
            if removed:
                print(
                    f"古いバックアップを {len(removed)} 件削除（最新{settings.backup_generations}世代を保持）。"
                )
    except (sqlite3.Error, SQLAlchemyError, OSError, ValueError, RuntimeError) as error:
        print(f"バックアップに失敗しました: {error}", file=sys.stderr)
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="判断せずに今すぐ取る")
    parser.add_argument("--dry-run", action="store_true", help="判断だけ表示して取らない")
    parser.add_argument(
        "--verify",
        type=Path,
        help="完成世代のDB全体・画像・プログラム・ハッシュを検証する（書き込みなし）",
    )
    parser.add_argument(
        "--require-volume",
        action="store_true",
        help="外付け媒体の明示設定を必須にする（Windows定期実行用）",
    )
    args = parser.parse_args(argv)
    if args.verify is not None:
        if args.force or args.dry_run or args.require_volume:
            parser.error("--verify と他のオプションは同時に指定できません。")
        try:
            manifest = verify_bundle(args.verify)
            program = sum(is_program_entry(name) for name in manifest["files"])
            images = len(manifest["files"]) - 1 - program
            print(f"検証成功: DB全体・画像{images}件・プログラム{program}件 / {args.verify}")
            return 0
        except (sqlite3.Error, OSError, ValueError, RuntimeError) as error:
            print(f"検証に失敗しました: {error}", file=sys.stderr)
            return 1
    return run(force=args.force, dry_run=args.dry_run, require_volume=args.require_volume)


if __name__ == "__main__":
    sys.exit(main())
