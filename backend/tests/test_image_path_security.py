import os

import pytest

from app.core.image_paths import resolve_image_file, validate_image_path
from scripts import purge_deleted


@pytest.mark.parametrize(
    "path",
    [
        "../secret.png",
        "images/../../secret.png",
        "/images/a.png",
        "C:/secret.png",
        "images\\..\\secret.png",
        "//server/share/a.png",
        "images/a.png:secret",
        "images/%2e%2e/a.png",
        "images/%252e%252e/a.png",
        "images/a\x00.png",
        "images/a.svg",
        "images/a.html",
        "images/./a.png",
        "images//a.png",
        "images/CON.png",
        "images/a.png.",
        "app.db",
        "backups/copy.png",
    ],
)
def test_rejects_traversal_windows_paths_and_active_content(path):
    with pytest.raises(ValueError):
        validate_image_path(path)


def test_only_images_can_be_deleted_and_db_is_preserved(tmp_path, monkeypatch):
    monkeypatch.setattr(purge_deleted, "DATA_DIR", tmp_path)
    database = tmp_path / "app.db"
    database.write_bytes(b"dummy database")
    backup = tmp_path / "backups" / "copy.png"
    backup.parent.mkdir()
    backup.write_bytes(b"dummy backup")
    image = tmp_path / "images" / "question.png"
    image.parent.mkdir()
    image.write_bytes(b"dummy image")
    for path in ("app.db", "backups/copy.png", "images/../app.db"):
        assert not purge_deleted._remove_image(path)
    assert purge_deleted._remove_image("images/question.png")
    assert not image.exists()
    assert database.read_bytes() == b"dummy database"
    assert backup.read_bytes() == b"dummy backup"


def test_normal_image_and_missing_image(tmp_path):
    image = tmp_path / "images" / "nested" / "question.PNG"
    image.parent.mkdir(parents=True)
    image.write_bytes(b"dummy image")
    assert resolve_image_file(tmp_path, "images/nested/question.PNG") == image.resolve()
    with pytest.raises(FileNotFoundError):
        resolve_image_file(tmp_path, "images/missing.png")


@pytest.mark.parametrize("directory_link", [False, True])
def test_links_cannot_read_or_delete_external_file(tmp_path, monkeypatch, directory_link):
    data = tmp_path / "data"
    data.mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    secret = outside / "secret.png"
    secret.write_bytes(b"dummy secret")
    link = data / "images" if directory_link else data / "images" / "secret.png"
    if not directory_link:
        link.parent.mkdir()
    try:
        os.symlink(outside if directory_link else secret, link, target_is_directory=directory_link)
    except OSError:
        pytest.skip("このWindows環境にはシンボリックリンク作成権限がない")
    monkeypatch.setattr(purge_deleted, "DATA_DIR", data)
    with pytest.raises(ValueError):
        resolve_image_file(data, "images/secret.png")
    assert not purge_deleted._remove_image("images/secret.png")
    assert secret.read_bytes() == b"dummy secret"
