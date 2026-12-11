"""アップロードされた図を data/images に新しい名前で保存する。

DB（question_images・blank_images など）にはファイルの場所だけを入れる。
"""

import uuid
from pathlib import Path

from fastapi import HTTPException

from app.db import database_url

# 1枚の上限。PDF から切り出した表・グラフなら十分な大きさ
MAX_IMAGE_BYTES = 10 * 1024 * 1024
# ファイルの先頭のバイト列で種類を見分ける（拡張子や Content-Type は信用しない）
SIGNATURES = (
    (b"\x89PNG\r\n\x1a\n", ".png"),
    (b"\xff\xd8\xff", ".jpg"),
    (b"GIF87a", ".gif"),
    (b"GIF89a", ".gif"),
)


def image_extension(data: bytes) -> str:
    for signature, extension in SIGNATURES:
        if data.startswith(signature):
            return extension
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    raise HTTPException(400, "図は PNG・JPEG・GIF・WebP の画像を指定してください。")


def save_upload(data: bytes) -> str:
    """アップロードされた画像を data/images に新しい名前で保存し、DB に入れる場所を返す。"""
    if not data or len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(400, "図は空でない10MB以内の画像を指定してください。")
    relative = f"images/{uuid.uuid4().hex}{image_extension(data)}"
    folder = Path(database_url.DATA_DIR) / "images"
    folder.mkdir(parents=True, exist_ok=True)
    # 名前は毎回新しく作るので、同じ名前のファイルを上書きしない（"xb"）
    with open(Path(database_url.DATA_DIR) / relative, "xb") as file:
        file.write(data)
    return relative
