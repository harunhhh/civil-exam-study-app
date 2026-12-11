"""本物の外付けHDDを使わず、Windowsバッチの設定必須化・終了コード・ログを確認。"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine

from app.db.base import Base
from scripts.backup_bundle import VOLUME_MARKER


@pytest.mark.skipif(os.name != "nt", reason="Windows cmd.exeの実行検証はWindows CIで行う")
def test_windows_batch_uses_its_location_and_propagates_failure_and_success(tmp_path):
    backend = Path(__file__).resolve().parents[1]
    isolated_backend = tmp_path / "application with spaces" / "backend"
    batch = isolated_backend / "scripts" / "windows" / "backup.bat"
    batch.parent.mkdir(parents=True)
    shutil.copyfile(backend / "scripts/windows/backup.bat", batch)
    source = tmp_path / "fictional.db"
    engine = create_engine(f"sqlite:///{source.as_posix()}")
    Base.metadata.create_all(engine)
    engine.dispose()
    volume = tmp_path / "fictional-volume"
    volume.mkdir()
    destination = volume / "backups"
    env = os.environ.copy()
    env.update(
        {
            "PYTHONPATH": str(backend),
            "SHIKAKU_ENVIRONMENT": "development",
            "SHIKAKU_DATABASE_URL": f"sqlite:///{source.as_posix()}",
            "SHIKAKU_BACKUP_DIR": str(destination),
            "SHIKAKU_BACKUP_VOLUME_ROOT": str(volume),
            "SHIKAKU_BACKUP_VOLUME_ID": "test-hdd",
        }
    )
    command = f'cmd.exe /d /s /c ""{batch}" "{sys.executable}""'
    result = subprocess.run(
        command,
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=60,
        check=False,
    )
    assert result.returncode == 1, result.stdout + result.stderr
    assert not destination.exists()
    log = isolated_backend.parent / "data/backup.log"
    assert "Result: 1" in log.read_text(encoding="utf-8")
    (volume / VOLUME_MARKER).write_text("test-hdd", encoding="utf-8")
    result = subprocess.run(
        command,
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=60,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "Result: 0" in log.read_text(encoding="utf-8")
    assert len(list(destination.glob("app-*/manifest.json"))) == 1
