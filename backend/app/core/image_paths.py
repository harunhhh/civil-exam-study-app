"""画像の相対パスと実体の両方を、data/images配下に限定する。"""

from pathlib import Path

IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
WINDOWS_DEVICES = {"con", "prn", "aux", "nul"} | {
    f"{prefix}{number}" for prefix in ("com", "lpt") for number in range(1, 10)
}


def validate_image_path(value: str) -> str:
    parts = value.split("/")
    if (
        len(parts) < 2
        or parts[0] != "images"
        or any(part in {"", ".", ".."} for part in parts)
        or any(ord(char) < 32 or char in '\\:%<>"|?*' for char in value)
        or any(part.endswith((".", " ")) for part in parts)
        or any(part.split(".", 1)[0].lower() in WINDOWS_DEVICES for part in parts)
        or Path(value).suffix.lower() not in IMAGE_SUFFIXES
    ):
        raise ValueError("図はdata/images配下の画像の相対パスで指定してください。")
    return value


def resolve_image_file(data_dir: Path, value: str) -> Path:
    relative = validate_image_path(value)
    root = data_dir.resolve()
    base = root / "images"
    if base.resolve() != base:
        raise ValueError("画像フォルダにリンクは使用できません。")
    candidate = root / relative
    # 中間ディレクトリとファイルのリンクも拒否し、リンク先を読み出したり削除したりしない。
    current = root
    for part in relative.split("/"):
        current = current / part
        if current.is_symlink() or getattr(current, "is_junction", lambda: False)():
            raise ValueError("画像パスにリンクは使用できません。")
    resolved = candidate.resolve()
    if not resolved.is_relative_to(base):
        raise ValueError("図の保存先が正しくありません。")
    if not resolved.is_file():
        raise FileNotFoundError("図が見つかりません。")
    return resolved
