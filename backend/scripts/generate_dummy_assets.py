"""公開用・デモ用のダミー画像アセットを生成するスクリプト (F29)。

社外発表やデモ時に、本物の会社ロゴやキャラクター素材を使わず、
すべてダミーのプレースホルダー画像に置き換えるためのもの。

外部ライブラリ（Pillow等）を使わず、Python 標準ライブラリのみで
正当な PNG バイナリを生成する。
"""

import sys
import zlib
from pathlib import Path


def create_solid_png(width: int, height: int, rgba: tuple[int, int, int, int]) -> bytes:
    """単色RGBAのPNGバイナリを生成する。"""
    r, g, b, a = rgba
    # PNG signature
    png = b"\x89PNG\r\n\x1a\n"

    def chunk(tag: bytes, data: bytes) -> bytes:
        length = len(data).to_bytes(4, "big")
        crc = zlib.crc32(tag + data).to_bytes(4, "big")
        return length + tag + data + crc

    # IHDR
    ihdr_data = (
        width.to_bytes(4, "big")
        + height.to_bytes(4, "big")
        + b"\x08"  # 8 bit
        + b"\x06"  # RGBA
        + b"\x00\x00\x00"  # compression, filter, interlace
    )
    png += chunk(b"IHDR", ihdr_data)

    # IDAT: 各行の先頭にフィルターバイト 0x00 を付け、RGBA を並べる
    row = b"\x00" + bytes([r, g, b, a]) * width
    raw_scanlines = row * height
    compressed = zlib.compress(raw_scanlines, 9)
    png += chunk(b"IDAT", compressed)

    # IEND
    png += chunk(b"IEND", b"")
    return png


def generate_assets(target_dir: Path) -> dict[str, int]:
    """デモ用のダミー画像を配置する。"""
    target_dir.mkdir(parents=True, exist_ok=True)

    # (ファイル名, 幅, 高さ, RGBA)
    # ロゴ・マークは水色系、キャラクターはオレンジ系の優しいダミー色
    assets = [
        ("company-logo.png", 120, 120, (59, 130, 246, 200)),  # 青系
        ("company-logo-text.png", 240, 60, (30, 64, 175, 220)),  # 濃紺系
        ("mascot.png", 160, 160, (249, 115, 22, 220)),  # オレンジ系
        ("mascot.jpg", 160, 160, (249, 115, 22, 255)),  # JPG名だがPNGでもブラウザ表示可
        ("みんなで(背景透過).png", 200, 160, (16, 185, 129, 200)),  # 緑系
    ]

    results = {}
    for filename, w, h, rgba in assets:
        dest = target_dir / filename
        data = create_solid_png(w, h, rgba)
        dest.write_bytes(data)
        results[filename] = len(data)

    return results


def main() -> int:
    base_dir = Path(__file__).resolve().parents[2]
    target_dir = base_dir / "frontend" / "public" / "private-assets"

    print(f"ダミー画像アセットを配置します: {target_dir}")
    created = generate_assets(target_dir)
    for name, size in created.items():
        print(f"  作成: {name} ({size} bytes)")
    print("完了しました。デモ環境でダミー画像が表示されます。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
