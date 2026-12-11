"""DB全体・参照画像・プログラム一式・検証情報を一つの完成世代にまとめる。"""

import hashlib
import json
import os
import shutil
import sqlite3
import tempfile
import time
from collections.abc import Iterator
from contextlib import closing, contextmanager
from datetime import datetime
from pathlib import Path, PurePosixPath

from app.core.config import settings
from app.core.image_paths import resolve_image_file
from app.db import database_url
from app.services.image_files import snapshot_image_paths

KIND = "shikaku-db-images-backup"
VOLUME_MARKER = ".shikaku-backup-volume"
# アプリのフォルダ（リポジトリ直下）は program/、BACKUP_EXTRA_DIRS は extra/<フォルダ名>/ に入れる
PROGRAM_DIR = "program"
EXTRA_DIR = "extra"
# 作り直せるもの・大きいものは入れない（data/ は DB と画像として別に保存する）
SKIP_NAMES = {
    ".git",
    ".venv",
    "node_modules",
    "__pycache__",
    ".pytest_cache",
    ".ruff_cache",
    ".mypy_cache",
    ".vite",
}


def linked(path: Path) -> bool:
    return path.is_symlink() or getattr(path, "is_junction", lambda: False)()


def is_program_entry(name: str) -> bool:
    return name.startswith((f"{PROGRAM_DIR}/", f"{EXTRA_DIR}/"))


def app_root() -> Path:
    """アプリのフォルダ（リポジトリ直下。本番は C:/shikaku-app/sikenbenkyou）。"""
    return database_url.DATA_DIR.parent


def program_sources() -> list[tuple[str, Path]]:
    """世代に入れるプログラムのフォルダと、世代内での置き場所を返す。"""
    sources = [(PROGRAM_DIR, app_root())]
    names = set()
    for path in settings.backup_extra_dirs:
        if not path.is_absolute() or linked(path) or not path.is_dir():
            raise RuntimeError(f"追加で保存するフォルダがありません（絶対パスで指定）: {path}")
        if path.name in names:
            raise RuntimeError(f"追加で保存するフォルダの名前が重複しています: {path.name}")
        names.add(path.name)
        sources.append((f"{EXTRA_DIR}/{path.name}", path))
    return sources


def program_files(root: Path, skip: set[Path]) -> Iterator[Path]:
    """root 以下のファイルを返す。リンクと、skip・SKIP_NAMES のフォルダはたどらない。"""
    for current, dirs, files in os.walk(root):
        base = Path(current)
        dirs[:] = sorted(
            name
            for name in dirs
            if name not in SKIP_NAMES
            and not linked(base / name)
            and (base / name).resolve() not in skip
        )
        for name in sorted(files):
            if not linked(base / name):
                yield base / name


def bundle_entry(directory: Path, name: str) -> Path:
    """manifest のプログラムの名前から、世代の中のファイルを返す。世代の外は指さない。"""
    relative = PurePosixPath(name)
    if (
        "\\" in name
        or ":" in name
        or relative.is_absolute()
        or relative.as_posix() != name
        or ".." in relative.parts
        or len(relative.parts) < 2
    ):
        raise RuntimeError(f"バックアップのファイル名が正しくありません: {name}")
    path = directory.joinpath(*relative.parts)
    current = path
    while current != directory:
        if linked(current):
            raise RuntimeError(f"バックアップの中にリンクがあります: {name}")
        current = current.parent
    if not path.resolve().is_relative_to(directory.resolve()):
        raise RuntimeError(f"バックアップのファイル名が正しくありません: {name}")
    return path


def validate_destination(db_path: Path, directory: Path, *, require_volume: bool = False) -> None:
    root, identity = settings.backup_volume_root, settings.backup_volume_id
    if (settings.environment == "production" or require_volume) and (
        settings.backup_dir is None or root is None or not identity
    ):
        raise RuntimeError(
            "本番では BACKUP_DIR・BACKUP_VOLUME_ROOT・BACKUP_VOLUME_ID を指定してください。"
        )
    if (root is None) != (identity is None) or (identity is not None and not identity.strip()):
        raise RuntimeError("保存媒体の場所と識別名は両方指定してください。")
    if root is not None:
        if not root.is_absolute() or not directory.is_absolute():
            raise RuntimeError("HDDと保存先は絶対パスで指定してください。")
        marker = root / VOLUME_MARKER
        if not root.is_dir() or linked(root) or linked(marker) or not marker.is_file():
            raise RuntimeError("バックアップHDDが未接続、または識別ファイルがありません。")
        if (
            marker.stat().st_size > 1024
            or marker.read_text(encoding="utf-8-sig").strip() != identity
        ):
            raise RuntimeError("バックアップ媒体の識別名が一致しません。")
        if (
            not directory.resolve().is_relative_to(root.resolve())
            or directory.resolve() == root.resolve()
        ):
            raise RuntimeError("保存先はHDD内の専用フォルダにしてください。")
    for parent in (directory, *directory.parents):
        if linked(parent):
            raise RuntimeError("保存先にリンクは使用できません。")
    if directory.exists() and not directory.is_dir():
        raise RuntimeError("保存先がフォルダではありません。")
    if db_path.resolve().is_relative_to(directory.resolve()):
        raise RuntimeError("保存先に元のDBを含めることはできません。")
    if directory.resolve().is_relative_to((database_url.DATA_DIR / "images").resolve()):
        raise RuntimeError("画像フォルダを保存先にはできません。")


@contextmanager
def backup_lock(directory: Path) -> Iterator[None]:
    path = directory / ".backup.lock"
    if linked(path):
        raise RuntimeError("ロックファイルにリンクは使用できません。")
    with path.open("a+b") as file:
        if file.seek(0, os.SEEK_END) == 0:
            file.write(b"\0")
            file.flush()
        file.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise RuntimeError("別のバックアップが実行中か、保存先をロックできません。") from error
        try:
            yield
        finally:
            file.seek(0)
            if os.name == "nt":
                msvcrt.locking(file.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(file.fileno(), fcntl.LOCK_UN)


def readonly_db(path: Path, *, immutable: bool = False) -> sqlite3.Connection:
    options = "?mode=ro&immutable=1" if immutable else "?mode=ro"
    return sqlite3.connect(path.resolve().as_uri() + options, uri=True, timeout=15)


def image_paths(db: sqlite3.Connection) -> set[str]:
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    result = set()
    for table in (
        "question_images",
        "blank_images",
        "first_exam_question_images",
        "first_exam_choice_images",
        "first_exam_explanation_images",
    ):
        if table in tables:
            result.update(row[0] for row in db.execute(f'SELECT image_path FROM "{table}"'))
    if "first_exam_questions" in tables:
        result.update(
            path if path.startswith("images/") else f"images/{path}"
            for (path,) in db.execute(
                "SELECT image_file FROM first_exam_questions WHERE image_file IS NOT NULL"
            )
            if path
        )
    if "question_revisions" in tables:
        for (value,) in db.execute("SELECT snapshot FROM question_revisions"):
            result.update(snapshot_image_paths(json.loads(value)))
    return result


def file_record(path: Path) -> dict:
    hashed = hashlib.sha256()
    size = 0
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            size += len(chunk)
            hashed.update(chunk)
    return {"size": size, "sha256": hashed.hexdigest()}


def is_bundle(path: Path) -> bool:
    try:
        manifest = path / "manifest.json"
        if (
            linked(path)
            or linked(manifest)
            or not manifest.is_file()
            or manifest.stat().st_size > 16 * 1024 * 1024
        ):
            return False
        value = json.loads(manifest.read_text(encoding="utf-8"))
        return (
            value.get("kind") == KIND
            and value.get("version") == 1
            and (path / "app.db").is_file()
            and not linked(path / "app.db")
            and (path / "images").is_dir()
            and not linked(path / "images")
        )
    except (OSError, ValueError, AttributeError):
        return False


def verify_bundle(directory: Path) -> dict:
    if not is_bundle(directory):
        raise RuntimeError("完成したDB・画像バックアップのフォルダを指定してください。")
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    files = manifest.get("files")
    if not isinstance(files, dict) or "app.db" not in files:
        raise RuntimeError("バックアップのファイル一覧が正しくありません。")
    for name, expected in files.items():
        if name == "app.db":
            path = directory / "app.db"
        elif is_program_entry(name):
            path = bundle_entry(directory, name)
        else:
            path = resolve_image_file(directory, name)
        if file_record(path) != expected:
            raise RuntimeError(f"バックアップのサイズ・ハッシュが一致しません: {name}")
    with closing(readonly_db(directory / "app.db", immutable=True)) as db:
        if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
            raise RuntimeError("バックアップしたDBの整合性検査に失敗しました。")
        required = image_paths(db)
    # プログラムが入っていない古い世代も、DB と画像がそろっていれば有効
    if required != {name for name in files if name != "app.db" and not is_program_entry(name)}:
        raise RuntimeError("DBが参照する画像とバックアップの画像一覧が一致しません。")
    return manifest


def create_bundle(db_path: Path, directory: Path, final: Path, now: datetime) -> Path:
    if final.exists():
        raise RuntimeError("同じ時刻のバックアップが存在します。少し待って再実行してください。")
    with tempfile.TemporaryDirectory(prefix=".app-backup-", dir=directory) as working:
        staging = Path(working)
        database = staging / "app.db"
        # WAL内の確定分も含むDB全体。元DBを誤って新規作成しないよう読み取り専用で開く。
        with closing(readonly_db(db_path)) as source, closing(sqlite3.connect(database)) as target:
            source.backup(target)
            # 取得元がWALでも、保存するDBは単体で完結させる。
            # 検証・復元時に世代内へ-wal/-shmを作らせない。
            target.execute("PRAGMA journal_mode=DELETE")
            if target.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise RuntimeError("バックアップしたDBの整合性検査に失敗しました。")
            paths = image_paths(target)
        (staging / "images").mkdir()
        records = {"app.db": file_record(database)}
        # 論理削除した問題と編集履歴の画像も含む。登録前の一時アップロードは対象外。
        for relative in sorted(paths):
            source = resolve_image_file(database_url.DATA_DIR, relative)
            before = source.stat()
            destination = staging / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
            after = source.stat()
            if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
                raise RuntimeError(f"保存中に画像が変更されました。再実行してください: {relative}")
            records[relative] = file_record(destination)
        # プログラム一式（コード・.env・画面のビルド・追加フォルダ）。保存先と data/ は入れない。
        skip = {directory.resolve(), database_url.DATA_DIR.resolve()}
        for prefix, root in program_sources():
            for source in program_files(root, skip):
                relative = f"{prefix}/{source.relative_to(root).as_posix()}"
                destination = staging / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, destination)
                records[relative] = file_record(destination)
        manifest = {"kind": KIND, "version": 1, "created_at": now.isoformat(), "files": records}
        (staging / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        verify_bundle(staging)
        validate_destination(db_path, directory)
        publish(staging, final)
    return final


def publish(staging: Path, final: Path) -> None:
    """作業フォルダを完成世代の名前にする。

    Windows ではコピー直後のファイルをウイルス対策ソフトが少しの間開いていて、
    名前の変更が拒否されることがあるため、短い間隔で数回やり直す。
    """
    for attempt in range(5):
        try:
            staging.rename(final)
            return
        except PermissionError:
            if attempt == 4:
                raise
            time.sleep(0.5)
