"""PDF画像化の前後で、1リクエスト分の資源使用量を制限する。"""

from dataclasses import dataclass, field
from math import isfinite

import pymupdf
from fastapi import HTTPException

MAX_RENDER_PIXELS = 16_000_000
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_OUTPUT_BYTES = 70 * 1024 * 1024
MAX_GALLERY_IMAGES = 450


@dataclass
class PdfImageBudget:
    max_pixels: int = MAX_RENDER_PIXELS
    max_image_bytes: int = MAX_IMAGE_BYTES
    max_output_bytes: int = MAX_OUTPUT_BYTES
    max_images: int = MAX_GALLERY_IMAGES
    image_count: int = field(default=0, init=False)
    output_bytes: int = field(default=0, init=False)

    def render(self, page, *, dpi: int, clip=None) -> bytes:
        # 件数と残容量は画像を生成する前に確認する。
        if self.image_count >= self.max_images or self.output_bytes >= self.max_output_bytes:
            self._too_large()
        region = page.rect if clip is None else pymupdf.Rect(clip) & page.rect
        if (
            not isfinite(dpi)
            or dpi <= 0
            or any(not isfinite(value) for value in region)
            or region.is_empty
            or region.is_infinite
        ):
            self._invalid_region()
        # 幅×高さの概算では端数の切り上げを落とすため、実際の画素境界で判定する。
        pixels = (region * pymupdf.Matrix(dpi / 72, dpi / 72)).irect
        if (
            pixels.width <= 0
            or pixels.height <= 0
            or pixels.width * pixels.height > self.max_pixels
        ):
            self._invalid_region()
        png = page.get_pixmap(clip=region, dpi=dpi, alpha=False).tobytes("png")
        if len(png) > self.max_image_bytes or self.output_bytes + len(png) > self.max_output_bytes:
            self._too_large()
        self.image_count += 1
        self.output_bytes += len(png)
        return png

    @staticmethod
    def _too_large():
        raise HTTPException(400, "抽出画像が上限を超えました。PDFを分割して再実行してください。")

    @staticmethod
    def _invalid_region():
        raise HTTPException(400, "大きすぎる画像領域があります。PDFを分割して再実行してください。")
