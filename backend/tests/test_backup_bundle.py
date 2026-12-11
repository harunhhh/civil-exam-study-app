"""実データ・外付けHDDを使わず、DB全体と画像の保存・失敗・世代管理を検証する。"""

import json
import shutil
import sqlite3
from datetime import timedelta
from pathlib import Path

import pytest
from pydantic import SecretStr
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from test_backup_db import NOW, add_exam_date, put_old_backup
from test_backup_recovery import snapshot

from app.core.config import settings
from app.db import database_url
from app.db.base import Base
from app.models import Blank, BlankImage, Question, QuestionImage, QuestionRevision, User
from scripts import backup_bundle, backup_db
from scripts.backup_bundle import VOLUME_MARKER, backup_lock, verify_bundle


@pytest.fixture
def bundle_env(tmp_path, monkeypatch):
    data = tmp_path / "data"
    data.mkdir()
    db_path = data / "source.db"
    backups = tmp_path / "backups"
    monkeypatch.setattr(database_url, "DATA_DIR", data)
    # tmp_path をアプリのフォルダとして扱う（data/ と保存先はプログラムに入らない）
    monkeypatch.setattr(backup_bundle, "app_root", lambda: tmp_path)
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{db_path.as_posix()}"))
    monkeypatch.setattr(settings, "backup_dir", backups)
    monkeypatch.setattr(settings, "backup_volume_root", None)
    monkeypatch.setattr(settings, "backup_volume_id", None)
    monkeypatch.setattr(settings, "backup_generations", 6)
    monkeypatch.setattr(settings, "environment", "development")
    engine = create_engine(f"sqlite:///{db_path.as_posix()}")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add(
            User(
                user_id=1,
                login_id="backup@example.com",
                name="架空",
                role="learner",
                password_hash="not-a-password",
            )
        )
        db.add(Question(question_id=1, grade=2, year=2026, number=1, text="架空{{イ}}"))
        db.flush()
        db.add(Blank(blank_id=1, question_id=1, label="イ", correct_answer="架空正答"))
        db.flush()
        db.add_all(
            [
                QuestionImage(question_id=1, image_path="images/problem.png"),
                BlankImage(blank_id=1, image_path="images/answer.png", purpose="explanation"),
                BlankImage(blank_id=1, image_path="images/alternative.webp", purpose="alternative"),
                QuestionRevision(
                    question_id=1,
                    operation="update",
                    snapshot={"images": [{"image_path": "images/history/old.png"}]},
                ),
            ]
        )
        db.commit()
    engine.dispose()
    for name in ["problem.png", "answer.png", "alternative.webp", "history/old.png", "unused.png"]:
        path = data / "images" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(("架空画像:" + name).encode())
    # 新しいテーブルも列の指定なしでDB全体に保存される。
    with sqlite3.connect(db_path) as db:
        db.execute("CREATE TABLE future_table (key TEXT, value BLOB)")
        db.execute("INSERT INTO future_table VALUES (?, ?)", ("架空", b"whole database"))
    return {"data": data, "db": db_path, "backups": backups, "tmp": tmp_path}


def saved(env):
    return backup_db.list_backups(env["backups"])[-1][1]


def test_entire_database_and_current_alternative_revision_images_share_one_generation(bundle_env):
    env = bundle_env
    expected = snapshot(env["db"])
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    manifest = verify_bundle(folder)
    assert snapshot(folder / "app.db") == expected
    assert set(manifest["files"]) == {
        "app.db",
        "images/problem.png",
        "images/answer.png",
        "images/alternative.webp",
        "images/history/old.png",
    }
    assert not (folder / "images/unused.png").exists()
    for name in set(manifest["files"]) - {"app.db"}:
        assert (folder / name).read_bytes() == (env["data"] / name).read_bytes()
    assert backup_db.main(["--verify", str(folder)]) == 0


def test_verify_detects_corrupt_database_or_image(bundle_env):
    env = bundle_env
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    (folder / "images/answer.png").write_bytes(b"changed")
    assert backup_db.main(["--verify", str(folder)]) == 1
    (folder / "images/answer.png").write_bytes((env["data"] / "images/answer.png").read_bytes())
    with sqlite3.connect(folder / "app.db") as db:
        db.execute("DELETE FROM users")
    assert backup_db.main(["--verify", str(folder)]) == 1


def test_verify_does_not_create_sqlite_sidecars_or_change_bundle(bundle_env):
    env = bundle_env
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    before = {str(p.relative_to(folder)): p.read_bytes() for p in folder.rglob("*") if p.is_file()}
    assert backup_db.main(["--verify", str(folder)]) == 0
    after = {str(p.relative_to(folder)): p.read_bytes() for p in folder.rglob("*") if p.is_file()}
    assert after == before
    assert not list(folder.glob("app.db-*"))


@pytest.mark.parametrize("cause", ["missing", "permission", "space"])
def test_failed_image_copy_keeps_every_old_backup_and_no_incomplete_generation(
    bundle_env, monkeypatch, cause
):
    env = bundle_env
    for month in range(1, 8):
        put_old_backup(env["backups"], NOW.replace(month=month))
    before = {p.name: p.read_bytes() for _, p in backup_db.list_backups(env["backups"])}
    if cause == "missing":
        (env["data"] / "images/answer.png").unlink()
    else:

        def fail(*args, **kwargs):
            if cause == "permission":
                raise PermissionError("架空の書き込み拒否")
            raise OSError(28, "架空の容量不足")

        monkeypatch.setattr(shutil, "copyfile", fail)
    assert backup_db.run(force=True, now=NOW) == 1
    assert {p.name: p.read_bytes() for _, p in backup_db.list_backups(env["backups"])} == before
    assert not list(env["backups"].glob(".app-backup-*"))


@pytest.mark.parametrize("cause", ["missing_root", "missing_marker", "wrong_id", "outside"])
def test_hdd_validation_prevents_local_fallback_and_dry_run_writes(bundle_env, monkeypatch, cause):
    env = bundle_env
    root = env["tmp"] / "external-volume"
    target = root / "backups"
    if cause != "missing_root":
        root.mkdir()
    if cause not in {"missing_root", "missing_marker"}:
        (root / VOLUME_MARKER).write_text(
            "wrong" if cause == "wrong_id" else "test-hdd", encoding="utf-8"
        )
    if cause == "outside":
        target = env["tmp"] / "another-drive" / "backups"
    monkeypatch.setattr(settings, "backup_volume_root", root)
    monkeypatch.setattr(settings, "backup_volume_id", "test-hdd")
    monkeypatch.setattr(settings, "backup_dir", target)
    assert backup_db.run(force=True, now=NOW) == 1
    assert backup_db.run(dry_run=True, now=NOW) == 1
    assert not target.exists()


def test_valid_volume_can_be_configured_without_changing_code_and_source_is_readonly(
    bundle_env, monkeypatch
):
    env = bundle_env
    root = env["tmp"] / "external-volume"
    root.mkdir()
    (root / VOLUME_MARKER).write_text("\ufefftest-hdd\n", encoding="utf-8")
    monkeypatch.setattr(settings, "backup_volume_root", root)
    monkeypatch.setattr(settings, "backup_volume_id", "test-hdd")
    monkeypatch.setattr(settings, "backup_dir", root / "application-backups")
    before = snapshot(env["db"])
    assert backup_db.run(dry_run=True, now=NOW) == 0
    assert not (root / "application-backups").exists()
    assert backup_db.run(force=True, now=NOW) == 0
    [(_, folder)] = backup_db.list_backups(root / "application-backups")
    verify_bundle(folder)
    assert snapshot(env["db"]) == before


def test_production_refuses_implicit_local_backup_destination(bundle_env, monkeypatch):
    monkeypatch.setattr(settings, "environment", "production")
    assert backup_db.run(force=True, now=NOW) == 1
    assert not bundle_env["backups"].exists()


def test_missed_exam_day_is_retried_when_hdd_returns(bundle_env):
    env = bundle_env
    put_old_backup(env["backups"], NOW.replace(day=1))
    add_exam_date(env["db"], NOW.date() - timedelta(days=3))
    assert backup_db.run(now=NOW) == 0
    assert len(backup_db.list_backups(env["backups"])) == 2
    assert backup_db.run(now=NOW + timedelta(days=1)) == 0
    assert len(backup_db.list_backups(env["backups"])) == 2


def test_only_six_complete_bundles_remain_and_unknown_directories_are_untouched(bundle_env):
    env = bundle_env
    other = env["backups"] / "app-20200101-000000"
    other.mkdir(parents=True)
    (other / "personal.txt").write_text("keep")
    for day in range(7):
        assert backup_db.run(force=True, now=NOW + timedelta(days=day)) == 0
    kept = backup_db.list_backups(env["backups"])
    assert len(kept) == 6
    assert kept[0][0].date() == NOW.date() + timedelta(days=1)
    for _, folder in kept:
        verify_bundle(folder)
    assert (other / "personal.txt").read_text() == "keep"


def test_simultaneous_run_and_timestamp_collision_do_not_overwrite(bundle_env):
    env = bundle_env
    env["backups"].mkdir()
    with backup_lock(env["backups"]):
        assert backup_db.run(force=True, now=NOW) == 1
    assert backup_db.run(force=True, now=NOW) == 0
    before = snapshot(saved(env) / "app.db")
    assert backup_db.run(force=True, now=NOW) == 1
    assert snapshot(saved(env) / "app.db") == before


def test_cleanup_error_keeps_successful_new_generation(bundle_env, monkeypatch, capsys):
    def fail(*args):
        raise PermissionError("架空の削除拒否")

    monkeypatch.setattr(backup_db, "remove_old_backups", fail)
    assert backup_db.run(force=True, now=NOW) == 1
    assert "保存済み" in capsys.readouterr().err
    verify_bundle(saved(bundle_env))


def test_bad_image_path_is_not_read_or_saved(bundle_env):
    env = bundle_env
    with sqlite3.connect(env["db"]) as db:
        db.execute("UPDATE question_images SET image_path='../source.db'")
    assert backup_db.run(force=True, now=NOW) == 1
    assert backup_db.list_backups(env["backups"]) == []


def test_symlinked_image_is_rejected(bundle_env):
    env = bundle_env
    source = env["data"] / "images/problem.png"
    source.unlink()
    try:
        source.symlink_to(env["db"])
    except OSError:
        pytest.skip("リンク作成権限がない環境")
    assert backup_db.run(force=True, now=NOW) == 1
    assert backup_db.list_backups(env["backups"]) == []


def test_verify_rejects_missing_image_and_traversal_manifest_without_writing(bundle_env):
    env = bundle_env
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    (folder / "images/problem.png").unlink()
    assert backup_db.main(["--verify", str(folder)]) == 1
    manifest = json.loads((folder / "manifest.json").read_text())
    manifest["files"]["../outside.db"] = manifest["files"]["app.db"]
    (folder / "manifest.json").write_text(json.dumps(manifest))
    assert backup_db.main(["--verify", str(folder)]) == 1
    assert not (env["tmp"] / "outside.db").exists()


def test_missing_source_does_not_create_an_empty_database(bundle_env, monkeypatch):
    path = bundle_env["tmp"] / "missing.db"
    monkeypatch.setattr(settings, "database_url", SecretStr(f"sqlite:///{path.as_posix()}"))
    assert backup_db.run(force=True, now=NOW) == 1
    assert not path.exists()
    assert not bundle_env["backups"].exists()


def test_media_identity_lost_during_copy_keeps_old_generations(bundle_env, monkeypatch):
    env = bundle_env
    root = env["tmp"] / "external"
    root.mkdir()
    marker = root / VOLUME_MARKER
    marker.write_text("test-hdd", encoding="utf-8")
    target = root / "backups"
    monkeypatch.setattr(settings, "backup_volume_root", root)
    monkeypatch.setattr(settings, "backup_volume_id", "test-hdd")
    monkeypatch.setattr(settings, "backup_dir", target)
    for month in range(1, 8):
        put_old_backup(target, NOW.replace(month=month))
    before = {p.name: p.read_bytes() for _, p in backup_db.list_backups(target)}
    original = shutil.copyfile

    def disconnect(source, destination):
        marker.unlink(missing_ok=True)
        return original(source, destination)

    monkeypatch.setattr(shutil, "copyfile", disconnect)
    assert backup_db.run(force=True, now=NOW) == 1
    assert {p.name: p.read_bytes() for _, p in backup_db.list_backups(target)} == before


def test_logically_deleted_question_and_archived_blank_images_are_included(bundle_env):
    env = bundle_env
    with sqlite3.connect(env["db"]) as db:
        db.execute("UPDATE questions SET deleted_at=?", (NOW.isoformat(),))
        db.execute("UPDATE blanks SET archived=1")
    assert backup_db.run(force=True, now=NOW) == 0
    manifest = verify_bundle(saved(env))
    assert {
        "images/problem.png",
        "images/answer.png",
        "images/alternative.webp",
        "images/history/old.png",
    } <= set(manifest["files"])


def test_windows_task_flag_refuses_implicit_local_destination_even_in_development(bundle_env):
    assert backup_db.main(["--force", "--require-volume"]) == 1
    assert not bundle_env["backups"].exists()


def put_program(root):
    files = {
        "backend/app/main.py": "架空コード",
        "backend/.env": "SHIKAKU_ENVIRONMENT=production",
        "frontend/dist/index.html": "<p>架空</p>",
        "pdf_tools/PDFCSV.py": "架空ツール",
        # 作り直せるもの・大きいものは入れない
        "backend/.venv/Lib/site.py": "仮想環境",
        "backend/app/__pycache__/main.cpython-314.pyc": "キャッシュ",
        ".git/HEAD": "ref",
        "frontend/node_modules/react/index.js": "依存",
    }
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


def program_entries(manifest):
    return {name for name in manifest["files"] if name.startswith(("program/", "extra/"))}


def test_program_files_share_the_generation_without_rebuildable_folders(bundle_env):
    env = bundle_env
    put_program(env["tmp"])
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    manifest = verify_bundle(folder)
    assert program_entries(manifest) == {
        "program/backend/app/main.py",
        "program/backend/.env",
        "program/frontend/dist/index.html",
        "program/pdf_tools/PDFCSV.py",
    }
    for name in program_entries(manifest):
        source = env["tmp"] / name.removeprefix("program/")
        assert (folder / name).read_bytes() == source.read_bytes()
    # DB・画像（data/）と保存先そのものはプログラムとして二重に入れない
    assert not (folder / "program/data").exists()
    assert not (folder / "program/backups").exists()
    assert backup_db.main(["--verify", str(folder)]) == 0


def test_extra_dirs_are_saved_under_their_folder_name(bundle_env, monkeypatch):
    env = bundle_env
    conf = env["tmp"] / "outside" / "nginx" / "conf"
    conf.mkdir(parents=True)
    (conf / "nginx.conf").write_text("server {}", encoding="utf-8")
    monkeypatch.setattr(settings, "backup_extra_dirs", [conf])
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    assert "extra/conf/nginx.conf" in verify_bundle(folder)["files"]
    assert (folder / "extra/conf/nginx.conf").read_text(encoding="utf-8") == "server {}"


@pytest.mark.parametrize("cause", ["missing", "relative", "duplicate"])
def test_bad_extra_dir_fails_without_incomplete_generation(bundle_env, monkeypatch, cause):
    env = bundle_env
    first = env["tmp"] / "a" / "conf"
    second = env["tmp"] / "b" / "conf"
    for path in (first, second):
        path.mkdir(parents=True)
    dirs = {
        "missing": [env["tmp"] / "no-such-folder"],
        "relative": [Path("conf")],
        "duplicate": [first, second],
    }[cause]
    monkeypatch.setattr(settings, "backup_extra_dirs", dirs)
    assert backup_db.run(force=True, now=NOW) == 1
    assert backup_db.list_backups(env["backups"]) == []
    assert not list(env["backups"].glob(".app-backup-*"))


def test_verify_detects_changed_or_missing_program_file(bundle_env):
    env = bundle_env
    put_program(env["tmp"])
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    (folder / "program/backend/.env").write_text("changed", encoding="utf-8")
    assert backup_db.main(["--verify", str(folder)]) == 1
    (folder / "program/backend/.env").unlink()
    assert backup_db.main(["--verify", str(folder)]) == 1


def test_verify_rejects_program_entry_outside_generation(bundle_env):
    env = bundle_env
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    manifest = json.loads((folder / "manifest.json").read_text())
    manifest["files"]["program/../../outside.txt"] = manifest["files"]["app.db"]
    (folder / "manifest.json").write_text(json.dumps(manifest))
    assert backup_db.main(["--verify", str(folder)]) == 1
    assert not (env["tmp"] / "outside.txt").exists()


def test_generation_without_program_files_is_still_valid(bundle_env):
    env = bundle_env
    put_program(env["tmp"])
    assert backup_db.run(force=True, now=NOW) == 0
    folder = saved(env)
    manifest = json.loads((folder / "manifest.json").read_text())
    for name in program_entries(manifest):
        del manifest["files"][name]
    (folder / "manifest.json").write_text(json.dumps(manifest))
    shutil.rmtree(folder / "program")
    assert backup_db.main(["--verify", str(folder)]) == 0


def test_rename_refused_briefly_after_copy_is_retried(bundle_env, monkeypatch):
    env = bundle_env
    original = Path.rename
    refused = []

    def busy_once(self, target):
        if self.name.startswith(".app-backup-") and len(refused) < 2:
            refused.append(self)
            raise PermissionError("架空のウイルス対策ソフトによる使用中")
        return original(self, target)

    monkeypatch.setattr(Path, "rename", busy_once)
    monkeypatch.setattr(backup_bundle.time, "sleep", lambda seconds: None)
    assert backup_db.run(force=True, now=NOW) == 0
    assert len(refused) == 2
    verify_bundle(saved(env))
