"""一次試験（学科試験・四肢択一）問題PDFから各問題（【No. 1】〜）の領域を高解像度画像として自動切り出しするサービス。"""

import base64
import re
from pathlib import Path

import pymupdf

from app.services.pdf_image_limits import PdfImageBudget


def infer_exam_info(text: str, filename: str) -> dict[str, int | str | None]:
    """PDFテキストおよびファイル名から級・年度・期を推測する。"""
    grade = None
    if (
        re.search(r"[1１]\s*級", text)
        or re.search(r"[1１]\s*Q", filename, re.IGNORECASE)
        or "1級" in filename
        or "１級" in filename
    ):
        grade = 1
    elif (
        re.search(r"[2２]\s*級", text)
        or re.search(r"[2２]\s*Q", filename, re.IGNORECASE)
        or "2級" in filename
        or "２級" in filename
    ):
        grade = 2

    year = None
    # 和暦の検出
    m_era = re.search(r"(令和|平成)\s*([0-9０-９元]+)\s*年", text) or re.search(
        r"(R|H|r|h)\s*([0-9]+)", filename
    )
    if m_era:
        era_name, era_val = m_era.group(1), m_era.group(2)
        if era_val in ("元", "１", "1"):
            num = 1
        else:
            num = int(era_val.translate(str.maketrans("０１２３４５６７８９", "0123456789")))
        if era_name in ("令和", "R", "r"):
            year = 2018 + num
        elif era_name in ("平成", "H", "h"):
            year = 1988 + num

    period = None
    m_period = re.search(r"問題\s*([ABＡＢ])", text) or re.search(r"([ABab])(?:\.pdf|$)", filename)
    if m_period:
        period = m_period.group(1).upper().translate(str.maketrans("ＡＢ", "AB"))
    elif "前期" in text or "前期" in filename:
        period = "前期"
    elif "後期" in text or "後期" in filename:
        period = "後期"

    return {"grade": grade, "year": year, "period": period}


def detect_first_exam_pdf(document: pymupdf.Document) -> bool:
    """PDFが一次試験（【No. 1】〜の見出しを持つ問題PDF）かどうか判定する。"""
    count = 0
    for page in document[:5]:
        t = page.get_text("text")
        if re.search(r"[【〔]\s*No\.\s*\d+\s*[】〕]", t):
            count += 1
    return count >= 1


def detect_first_exam_answer_pdf(document: pymupdf.Document, filename: str = "") -> bool:
    """PDFが一次試験の解答・正答PDFかどうか判定する。"""
    if len(document) > 5:
        return False

    first_page_text = document[0].get_text("text") if len(document) > 0 else ""
    fn_lower = filename.lower()

    # キーワード検出
    has_answer_word = (
        any(w in first_page_text for w in ["正答肢", "正答", "第一次検定", "解答"])
        or any(w in fn_lower for w in ["答え", "解答", "answer", "seitou", "kaitou"])
    )

    # 問題文の特徴（多数の【No.】）がないことを確認
    no_count = len(document[0].search_for("【No.") + document[0].search_for("〔No."))

    return has_answer_word and no_count <= 2


def extract_first_exam_answers_from_pdf(
    data: bytes,
    filename: str,
    dpi: int = 200,
    *,
    budget: PdfImageBudget | None = None,
) -> list[dict]:
    """一次試験の解答PDFから正答表画像を切り出し、正答マッピング情報とともに返す。"""
    budget = budget if budget is not None else PdfImageBudget()
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if not detect_first_exam_answer_pdf(doc, filename):
            return []

        stem = Path(filename).stem
        first_page_text = doc[0].get_text("text") if len(doc) > 0 else ""
        info = infer_exam_info(first_page_text, filename)

        extracted = []
        for page_idx, page in enumerate(doc, start=1):
            tabs = page.find_tables().tables
            if tabs:
                for t in tabs:
                    grid = t.extract()
                    table_answers: dict[str, int] = {}
                    table_period = None

                    # グリッドから period と (q_num, choice) を解析
                    for r_idx in range(0, len(grid), 2):
                        if r_idx + 1 >= len(grid):
                            break
                        num_row = grid[r_idx]
                        ans_row = grid[r_idx + 1]
                        for c_idx in range(len(num_row)):
                            n_str = str(num_row[c_idx] or "").strip()
                            a_str = str(ans_row[c_idx] or "").strip()
                            if "Ａ" in n_str or "A" in n_str:
                                table_period = "A"
                            elif "Ｂ" in n_str or "B" in n_str:
                                table_period = "B"

                            m_n = re.search(r"\b(\d+)\b", n_str)
                            m_a = re.search(r"\b([1-4])\b", a_str)
                            if m_n and m_a:
                                q_num = int(m_n.group(1))
                                choice = int(m_a.group(1))
                                table_answers[str(q_num)] = choice

                    # 期がテーブル内で見つからなければファイル・ページ情報から補完
                    resolved_period = table_period or info.get("period")

                    # 表の画像を切り出す
                    clip = pymupdf.Rect(t.bbox)
                    clip = pymupdf.Rect(
                        max(0.0, clip.x0 - 5),
                        max(0.0, clip.y0 - 5),
                        min(page.rect.width, clip.x1 + 5),
                        min(page.rect.height, clip.y1 + 5),
                    )
                    png_bytes = budget.render(page, clip=clip, dpi=dpi)
                    b64 = base64.b64encode(png_bytes).decode("ascii")

                    period_suffix = f"_{resolved_period}" if resolved_period else ""
                    name = f"{stem}{period_suffix}_正答表.png"
                    extracted.append(
                        {
                            "name": name,
                            "source": filename,
                            "page": page_idx,
                            "kind": "一次試験正答表",
                            "grade": info.get("grade"),
                            "year": info.get("year"),
                            "period": resolved_period,
                            "answers": table_answers,
                            "data_url": f"data:image/png;base64,{b64}",
                        }
                    )
            else:
                # 表がない場合（スキャンPDFなど）、ページ全体を正答表画像として切り出す
                png_bytes = budget.render(page, dpi=dpi)
                b64 = base64.b64encode(png_bytes).decode("ascii")
                name = f"{stem}_正答表_p{page_idx}.png"
                extracted.append(
                    {
                        "name": name,
                        "source": filename,
                        "page": page_idx,
                        "kind": "一次試験正答表",
                        "grade": info.get("grade"),
                        "year": info.get("year"),
                        "period": info.get("period"),
                        "answers": {},
                        "data_url": f"data:image/png;base64,{b64}",
                    }
                )

        return extracted


def find_question_boxes(page: pymupdf.Page) -> list[tuple[int, pymupdf.Rect]]:
    """ページ内の各問題（【No. X】）の矩形（y0, y1）を計算する。"""
    page_rect = page.rect
    bottom_limit = page_rect.height - 40  # ページ下部のノンブル等の手前

    # 【No. を検索
    no_rects = (
        page.search_for("【No.")
        or page.search_for("【No")
        or page.search_for("〔No.")
        or page.search_for("〔No")
    )
    if not no_rects:
        return []

    no_rects.sort(key=lambda r: r.y0)

    q_items: list[tuple[int, pymupdf.Rect]] = []
    for r in no_rects:
        area = pymupdf.Rect(r.x0 - 5, r.y0 - 5, r.x1 + 45, r.y1 + 5)
        t = page.get_text("text", clip=area)
        m = re.search(r"[【〔]\s*No\.\s*(\d+)\s*[】〕]", t)
        if m:
            q_num = int(m.group(1))
            # 重複検出を防止
            if not any(num == q_num for num, _ in q_items):
                q_items.append((q_num, r))

    if not q_items:
        return []

    # ページ内の描画要素（図や線画、文字ブロック）の下端を集める（ノンブル等のページ番号テキストは除外）
    drawings = page.get_drawings()
    drawings_y1 = [d["rect"].y1 for d in drawings if d["rect"].y1 <= bottom_limit + 10]
    blocks = page.get_text("blocks")
    blocks_y1 = []
    for b in blocks:
        txt = b[4].strip()
        if re.match(r"^[―\-ー\s]*\d+\s*[―\-ー\s]*$", txt):
            continue
        if b[3] <= bottom_limit + 10:
            blocks_y1.append(b[3])
    all_elements_y1 = drawings_y1 + blocks_y1

    boxes: list[tuple[int, pymupdf.Rect]] = []
    for i, (q_num, r) in enumerate(q_items):
        y0 = max(35.0, r.y0 - 15.0)  # ルビ（振り仮名）を考慮して上方にマージン
        if i + 1 < len(q_items):
            next_r = q_items[i + 1][1]
            y1 = max(y0 + 30.0, next_r.y0 - 15.0)
        else:
            relevant = [y for y in all_elements_y1 if y >= y0]
            content_y1 = max(relevant) if relevant else bottom_limit
            y1 = min(bottom_limit, content_y1 + 12.0)

        boxes.append((q_num, pymupdf.Rect(50.0, y0, page_rect.width - 50.0, y1)))

    return boxes


def find_question_choices(
    page: pymupdf.Page,
    q_rect: pymupdf.Rect,
) -> tuple[pymupdf.Rect | None, dict[int, pymupdf.Rect]]:
    """問題矩形 q_rect 内から問題文および選択肢⑴〜⑷の正確な境界（ルビ・行間の中間）を計算する。"""
    data = page.get_text("dict")
    spans = []
    for block in data.get("blocks", []):
        if "lines" not in block:
            continue
        for line in block["lines"]:
            for s in line["spans"]:
                txt = s["text"].strip()
                if txt:
                    spans.append({
                        "text": txt,
                        "y0": s["bbox"][1],
                        "y1": s["bbox"][3],
                    })

    q_spans = [s for s in spans if q_rect.y0 - 2.0 <= s["y0"] <= q_rect.y1 + 2.0]
    if not q_spans:
        return None, {}

    # 選択肢マーク ⑴〜⑷ または (1)〜(4)
    marks = {}
    for num, mark in enumerate(["⑴", "⑵", "⑶", "⑷"], 1):
        hits = [s for s in q_spans if mark in s["text"]]
        if hits:
            marks[num] = hits[0]["y0"]

    if len(marks) < 4:
        marks = {}
        for num in range(1, 5):
            for pattern in [f"({num})", f"（{num}）"]:
                hits = [s for s in q_spans if pattern in s["text"]]
                if hits:
                    marks[num] = hits[0]["y0"]
                    break

    if len(marks) != 4 or not (marks[1] < marks[2] < marks[3] < marks[4]):
        return None, {}

    # スパンを問題文と選択肢1〜4の5つに分類（ルビがマークの直上約8pt以内にあるためマージン考慮）
    prob_spans = [s for s in q_spans if s["y0"] < marks[1] - 8.0]
    c1_spans = [s for s in q_spans if marks[1] - 8.0 <= s["y0"] < marks[2] - 8.0]
    c2_spans = [s for s in q_spans if marks[2] - 8.0 <= s["y0"] < marks[3] - 8.0]
    c3_spans = [s for s in q_spans if marks[3] - 8.0 <= s["y0"] < marks[4] - 8.0]
    c4_spans = [s for s in q_spans if s["y0"] >= marks[4] - 8.0]

    if not prob_spans or not c1_spans or not c2_spans or not c3_spans or not c4_spans:
        return None, {}

    # 図形や描画要素（問題文中の図など）の下端も考慮
    drawings = page.get_drawings()
    prob_drawings_y1 = [
        d["rect"].y1 for d in drawings if q_rect.y0 <= d["rect"].y0 and d["rect"].y1 < marks[1] - 8.0
    ]
    prob_y1 = max([s["y1"] for s in prob_spans] + prob_drawings_y1)

    c1_y0 = min(s["y0"] for s in c1_spans)
    c1_y1 = max(s["y1"] for s in c1_spans)
    c2_y0 = min(s["y0"] for s in c2_spans)
    c2_y1 = max(s["y1"] for s in c2_spans)
    c3_y0 = min(s["y0"] for s in c3_spans)
    c3_y1 = max(s["y1"] for s in c3_spans)
    c4_y0 = min(s["y0"] for s in c4_spans)
    c4_y1 = max(s["y1"] for s in c4_spans)

    # 各要素間の余白の中央をカット境界とする（ルビ切れ・写り込みを完全防止）
    b0 = (prob_y1 + c1_y0) / 2
    b1 = (c1_y1 + c2_y0) / 2
    b2 = (c2_y1 + c3_y0) / 2
    b3 = (c3_y1 + c4_y0) / 2
    b4 = min(q_rect.y1, c4_y1 + 8.0)

    # 境界が単調増加していることを検証
    if not (q_rect.y0 < b0 < b1 < b2 < b3 < b4):
        return None, {}

    prob_rect = pymupdf.Rect(q_rect.x0, q_rect.y0, q_rect.x1, b0)
    choice_rects = {
        1: pymupdf.Rect(q_rect.x0, b0, q_rect.x1, b1),
        2: pymupdf.Rect(q_rect.x0, b1, q_rect.x1, b2),
        3: pymupdf.Rect(q_rect.x0, b2, q_rect.x1, b3),
        4: pymupdf.Rect(q_rect.x0, b3, q_rect.x1, b4),
    }
    return prob_rect, choice_rects


def extract_first_exam_questions_from_pdf(
    data: bytes,
    filename: str,
    dpi: int = 180,
    *,
    budget: PdfImageBudget | None = None,
) -> list[dict]:
    """一次試験PDFから各問題・各選択肢を高解像度画像として高精度に切り出して返す。"""
    budget = budget if budget is not None else PdfImageBudget()
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if not detect_first_exam_pdf(doc):
            return []

        doc_text = "\n".join(doc[i].get_text("text") for i in range(min(3, len(doc))))
        info = infer_exam_info(doc_text, filename)
        stem = Path(filename).stem

        extracted = []
        for page_idx, page in enumerate(doc, start=1):
            boxes = find_question_boxes(page)
            for q_num, clip in boxes:
                prob_rect, choice_rects = find_question_choices(page, clip)
                if prob_rect and len(choice_rects) == 4:
                    # 1. 問題文画像
                    b64_prob = base64.b64encode(
                        budget.render(page, clip=prob_rect, dpi=dpi)
                    ).decode("ascii")
                    extracted.append(
                        {
                            "name": f"{stem}_No{q_num:03d}_問題.png",
                            "source": filename,
                            "page": page_idx,
                            "kind": "一次試験問題",
                            "question_number": q_num,
                            "target_label": None,
                            "grade": info.get("grade"),
                            "year": info.get("year"),
                            "period": info.get("period"),
                            "data_url": f"data:image/png;base64,{b64_prob}",
                        }
                    )
                    # 2. 選択肢1〜4画像
                    for c_num in range(1, 5):
                        c_clip = choice_rects[c_num]
                        b64_c = base64.b64encode(budget.render(page, clip=c_clip, dpi=dpi)).decode(
                            "ascii"
                        )
                        extracted.append(
                            {
                                "name": f"{stem}_No{q_num:03d}_選択肢{c_num}.png",
                                "source": filename,
                                "page": page_idx,
                                "kind": "一次試験選択肢",
                                "question_number": q_num,
                                "target_label": f"choice:{c_num}",
                                "grade": info.get("grade"),
                                "year": info.get("year"),
                                "period": info.get("period"),
                                "data_url": f"data:image/png;base64,{b64_c}",
                            }
                        )
                else:
                    # 選択肢がグリッド状の図面などの特殊問題は、全体1枚として安全に切り出し
                    png_bytes = budget.render(page, clip=clip, dpi=dpi)
                    b64 = base64.b64encode(png_bytes).decode("ascii")

                    name = f"{stem}_No{q_num:03d}.png"
                    extracted.append(
                        {
                            "name": name,
                            "source": filename,
                            "page": page_idx,
                            "kind": "一次試験問題",
                            "question_number": q_num,
                            "target_label": None,
                            "grade": info.get("grade"),
                            "year": info.get("year"),
                            "period": info.get("period"),
                            "data_url": f"data:image/png;base64,{b64}",
                        }
                    )

        return extracted
