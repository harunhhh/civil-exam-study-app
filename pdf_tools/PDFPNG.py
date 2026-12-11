"""PDF内の問題・解答にある図表をページ画像として切り出す。

使い方:
  1. PDFを ``pdf_clip/input`` に入れる。
  2. ``python PDFCLIPKOTAE.py`` を実行する。
  3. ``pdf_clip/output/<PDF名>/`` のPNGと ``clips.csv`` を確認する。

画像オブジェクト、罫線表、図形・グラフを検出し、元ページの一部を
高解像度で保存する。レイアウトにより検出漏れ・余分な切り出しがあるため、
出力CSVに元ページの座標と文字情報を記録する。ページ全面のスキャン画像は除外する。
"""

import csv
import re
import unicodedata
from pathlib import Path

import pymupdf


BASE_DIR = Path(__file__).resolve().parent
INPUT_DIR = BASE_DIR / "pdf_clip" / "input"
OUTPUT_DIR = BASE_DIR / "pdf_clip" / "output"
DPI = 220
MIN_AREA = 1800
MAX_PAGE_RATIO = 0.88
MAX_IMAGE_PAGE_RATIO = 0.65
PADDING = 5


def safe_name(value: str) -> str:
    value = unicodedata.normalize("NFKC", value)
    value = re.sub(r"[^\w.-]+", "_", value, flags=re.UNICODE).strip("_.")
    return value or "pdf"


def page_text(page) -> str:
    return re.sub(r"\s+", " ", page.get_text("text")).strip()


def add_rect(rects, rect, page_rect, source):
    rect = pymupdf.Rect(rect) & page_rect
    if rect.is_empty or rect.is_infinite:
        return
    if rect.width * rect.height < MIN_AREA:
        return
    if rect.width * rect.height > page_rect.width * page_rect.height * MAX_PAGE_RATIO:
        return
    rects.append({"rect": rect, "source": source})


def collect_regions(page):
    """画像、表、線画等の領域を集め、重複・包含領域をまとめる。"""
    page_rect = page.rect
    regions = []

    for item in page.get_image_info(xrefs=True):
        bbox = pymupdf.Rect(item["bbox"]) & page_rect
        page_area = page_rect.width * page_rect.height
        # ページ全体を画像化したスキャンは、図版ではなくページ背景として扱う。
        if page_area and bbox.width * bbox.height / page_area < MAX_IMAGE_PAGE_RATIO:
            add_rect(regions, bbox, page_rect, "画像")

    try:
        for table in page.find_tables().tables:
            add_rect(regions, table.bbox, page_rect, "表")
    except (AttributeError, RuntimeError, ValueError):
        pass

    # ベクター描画で作られた図、グラフ、工程表をクラスタとして検出。
    try:
        drawings = page.cluster_drawings(x_tolerance=5, y_tolerance=5)
    except (AttributeError, RuntimeError, ValueError):
        drawings = []
    page_area = page_rect.width * page_rect.height
    for bbox in drawings:
        rect = pymupdf.Rect(bbox)
        area = rect.width * rect.height
        ratio = rect.width / rect.height if rect.height else 0
        if area / page_area < 0.002 or not 0.08 <= ratio <= 12:
            continue
        add_rect(regions, rect, page_rect, "図形・グラフ")

    # 表/グラフと画像が近接しているものは、分割せず一つの読みやすい範囲にする。
    regions.sort(key=lambda entry: (entry["rect"].y0, entry["rect"].x0))
    merged = []
    for entry in regions:
        rect = entry["rect"]
        match = None
        for current in merged:
            old = current["rect"]
            expanded = pymupdf.Rect(old.x0 - 8, old.y0 - 8, old.x1 + 8, old.y1 + 8)
            intersection = expanded & rect
            if not intersection.is_empty and intersection.width * intersection.height > 0:
                match = current
                break
        if match:
            match["rect"] |= rect
            kinds = set(match["source"].split("+") + [entry["source"]])
            match["source"] = "+".join(sorted(kinds))
        else:
            merged.append({"rect": pymupdf.Rect(rect), "source": entry["source"]})
    return merged


def classify(pdf_name):
    name = unicodedata.normalize("NFKC", pdf_name).lower()
    if re.search(r"解答|答案|回答|正答|解説|answer|ans|kaitou", name):
        return "解答"
    if "問題" in name or "mondai" in name or "question" in name:
        return "問題"
    return "未判定"


def clip_pdf(pdf_path: Path):
    target = OUTPUT_DIR / safe_name(pdf_path.stem)
    target.mkdir(parents=True, exist_ok=True)
    kind = classify(pdf_path.name)
    records = []

    with pymupdf.open(pdf_path) as document:
        for page_index, page in enumerate(document, start=1):
            text = page_text(page)
            page_prefix = f"{safe_name(pdf_path.stem)}_p{page_index:03d}"

            for clip_index, region in enumerate(collect_regions(page), start=1):
                rect = region["rect"]
                clip = pymupdf.Rect(
                    max(page.rect.x0, rect.x0 - PADDING),
                    max(page.rect.y0, rect.y0 - PADDING),
                    min(page.rect.x1, rect.x1 + PADDING),
                    min(page.rect.y1, rect.y1 + PADDING),
                )
                filename = f"{page_prefix}_clip{clip_index:02d}.png"
                page.get_pixmap(clip=clip, dpi=DPI, alpha=False).save(target / filename)
                records.append({
                    "pdf": pdf_path.name, "document_type": kind, "pdf_page": page_index,
                    "clip_type": region["source"], "image_file": filename,
                    "x0": round(clip.x0, 1), "y0": round(clip.y0, 1),
                    "x1": round(clip.x1, 1), "y1": round(clip.y1, 1),
                    "page_text": text[:500],
                })

    columns = ["pdf", "document_type", "pdf_page", "clip_type", "image_file",
               "x0", "y0", "x1", "y1", "page_text"]
    with (target / "clips.csv").open("w", newline="", encoding="utf-8-sig") as stream:
        writer = csv.DictWriter(stream, fieldnames=columns, quoting=csv.QUOTE_ALL)
        writer.writeheader()
        writer.writerows(records)
    return len(records), target


def main():
    INPUT_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(path for path in INPUT_DIR.iterdir()
                   if path.is_file() and path.suffix.lower() == ".pdf")
    if not files:
        print(f"PDFをここに置いてください: {INPUT_DIR}")
        return
    for pdf_path in files:
        try:
            count, target = clip_pdf(pdf_path)
            print(f"{pdf_path.name}: {count}件 -> {target}")
        except Exception as exc:
            print(f"{pdf_path.name}: 失敗 ({type(exc).__name__}: {exc})")


if __name__ == "__main__":
    main()
