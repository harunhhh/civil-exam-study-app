"""PDFPNGの領域抽出を再利用する。CSV変換・問題との自動対応付けは行わない。"""

import base64
import importlib.util
from functools import lru_cache
from pathlib import Path
from threading import BoundedSemaphore

import pymupdf
from fastapi import HTTPException

from app.services.first_exam_pdf import (
    detect_first_exam_answer_pdf,
    detect_first_exam_pdf,
    extract_first_exam_answers_from_pdf,
    extract_first_exam_questions_from_pdf,
)
from app.services.pdf_image_limits import (
    MAX_GALLERY_IMAGES,
    MAX_OUTPUT_BYTES,
    PdfImageBudget,
)

_slots = BoundedSemaphore(1)
MAX_PDF_BYTES = 20 * 1024 * 1024


@lru_cache(maxsize=1)
def extractor():
    path = Path(__file__).resolve().parents[3] / "pdf_tools" / "PDFPNG.py"
    spec = importlib.util.spec_from_file_location("pdf_image_extractor", path)
    if spec is None or spec.loader is None or not path.is_file():
        raise HTTPException(503, "PDF画像抽出プログラムを読み込めません。")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def extract_gallery(files: list[tuple[str, bytes]], mode: str = "add"):
    if not files or len(files) > 8 or sum(len(data) for _, data in files) > MAX_PDF_BYTES:
        raise HTTPException(400, "PDFは8ファイル以内、合計20MB以内で指定してください。")
    if not _slots.acquire(blocking=False):
        raise HTTPException(429, "画像抽出を実行中です。少し待ってから再実行してください。")
    images, warnings, pages = [], [], 0
    budget = PdfImageBudget(max_output_bytes=MAX_OUTPUT_BYTES, max_images=MAX_GALLERY_IMAGES)
    try:
        tool = extractor()
        for source, data in files:
            if Path(source).suffix.lower() != ".pdf" or not data:
                raise HTTPException(400, "空でないPDFファイルを指定してください。")
            with pymupdf.open(stream=data, filetype="pdf") as document:
                pages += len(document)
                if document.needs_pass or pages > 100:
                    raise HTTPException(
                        400, "暗号化されていないPDFを合計100ページ以内で指定してください。"
                    )
                before = len(images)

                # 問題編集画面（mode == "edit"）での一次試験PDF取り込み：
                # 全問自動切り出しではなく、ページごとに取り込んでユーザが手動でトリミングできるようにする
                if mode == "edit" and (
                    detect_first_exam_pdf(document)
                    or detect_first_exam_answer_pdf(document, source)
                ):
                    for number, page in enumerate(document, 1):
                        png = budget.render(page, dpi=tool.DPI)
                        images.append(
                            {
                                "name": f"{tool.safe_name(Path(source).stem)}_p{number:03d}.png",
                                "source": Path(source).name,
                                "page": number,
                                "kind": "一次試験ページ",
                                "data_url": "data:image/png;base64,"
                                + base64.b64encode(png).decode("ascii"),
                            }
                        )
                    if len(images) > before:
                        continue

                # 一次試験問題PDF（【No. 1】〜）の検出
                if detect_first_exam_pdf(document):
                    images.extend(
                        extract_first_exam_questions_from_pdf(data, source, budget=budget)
                    )
                    if len(images) > before:
                        continue

                # 一次試験解答・正答PDFの検出
                if detect_first_exam_answer_pdf(document, source):
                    images.extend(extract_first_exam_answers_from_pdf(data, source, budget=budget))
                    if len(images) > before:
                        continue

                for number, page in enumerate(document, 1):
                    for index, region in enumerate(tool.collect_regions(page), 1):
                        rect = region["rect"]
                        clip = (
                            pymupdf.Rect(
                                rect.x0 - tool.PADDING,
                                rect.y0 - tool.PADDING,
                                rect.x1 + tool.PADDING,
                                rect.y1 + tool.PADDING,
                            )
                            & page.rect
                        )
                        png = budget.render(page, clip=clip, dpi=tool.DPI)
                        images.append(
                            {
                                "name": f"{tool.safe_name(Path(source).stem)}_p{number:03d}_clip{index:02d}.png",
                                "source": Path(source).name,
                                "page": number,
                                "kind": region["source"],
                                "data_url": "data:image/png;base64,"
                                + base64.b64encode(png).decode("ascii"),
                            }
                        )
                if len(images) == before:
                    warnings.append(
                        f"{Path(source).name}：図表を検出できませんでした。必要なら画像ファイルを追加してください。"
                    )
        return {"images": images, "warnings": warnings}
    except (RuntimeError, ValueError):
        raise HTTPException(400, "PDFを読み込めません。破損や形式を確認してください。") from None
    finally:
        _slots.release()
