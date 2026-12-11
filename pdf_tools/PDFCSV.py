# PDFから穴埋め形式の問題が載っているページを抽出し、CSVに出力する。

import csv
import os
import re
import unicodedata

import pymupdf

OCR_WARNING_SHOWN = False
OCR_AVAILABLE = None
OCR_CORRUPTION_RATIO_THRESHOLD = 0.04


def normalize_for_match(text):
    """全角・半角などの表記差をならして判定しやすくする。"""
    text = unicodedata.normalize("NFKC", text)
    return re.sub(r"\s+", "", text)


def collect_spans(page, textpage=None):
    """ページから、座標付きの文字列断片を集める。"""
    spans = []
    page_dict = page.get_text("dict", textpage=textpage)
    for block in page_dict.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            for span in line.get("spans", []):
                raw_text = span.get("text", "")
                text = raw_text.strip()
                # 埋め込みフォントの不正な対応表で、穴ラベルがタブ等として
                # 抽出されることがある。制御文字だけのspanも捨てずに保持する。
                if not text and raw_text and all(ord(char) < 32 for char in raw_text):
                    text = raw_text
                bbox = span.get("bbox")
                if text and bbox and span.get("size", 0) >= 8.5:
                    spans.append({
                        "text": text,
                        "x0": bbox[0], "y0": bbox[1],
                        "x1": bbox[2], "y1": bbox[3],
                    })
    return spans


def has_corrupt_characters(spans):
    """PDF内の対応表が壊れたときに出る制御文字などを検知する。"""
    for span in spans:
        for char in span["text"]:
            if (ord(char) < 32 and char not in "\t\n\r") or char in " □▯":
                return True
    return False


def count_corrupt_characters(spans):
    return sum(
        1
        for span in spans
        for char in span["text"]
        if (ord(char) < 32 and char not in "\t\n\r") or char in " □▯"
    )


def normalize_problem_heading(section, next_problem_number):
    """問題番号が文字化けしている見出しを、PDF内の出現順で補う。"""
    for index, line in enumerate(section):
        normalized = unicodedata.normalize("NFKC", line).strip()
        match = re.match(r"^([【〔\[]問題)(.*?)([】\]])(.*)$", normalized)
        if not match:
            continue

        prefix, number_text, closing, suffix = match.groups()
        number_match = re.search(r"\d+", number_text)
        if number_match:
            number = int(number_match.group(0))
            next_problem_number = max(next_problem_number, number + 1)
        else:
            number = next_problem_number
            next_problem_number += 1
        section[index] = f"{prefix}{number}{closing}{suffix}"
        break
    return next_problem_number


def repair_corrupt_spans(native_spans, ocr_spans):
    """本文は元テキストを保ち、文字化けした字だけ近接OCR結果で補う。"""
    for native in native_spans:
        repaired = []
        for char in native["text"]:
            is_corrupt = (ord(char) < 32 and char not in "\t\n\r") or char in " □▯"
            if not is_corrupt:
                repaired.append(char)
                continue

            candidates = []
            for ocr in ocr_spans:
                # OCRの文字枠が元の文字枠と重なるものだけ候補にする。
                x_overlap = min(native["x1"], ocr["x1"]) - max(native["x0"], ocr["x0"])
                y_overlap = min(native["y1"], ocr["y1"]) - max(native["y0"], ocr["y0"])
                if x_overlap <= 0 or y_overlap <= 0:
                    continue
                ocr_token = re.search(r"[0-9A-Za-z]", ocr["text"])
                if ocr_token:
                    center_distance = abs(
                        (native["x0"] + native["x1"]) / 2
                        - (ocr["x0"] + ocr["x1"]) / 2
                    )
                    candidates.append((center_distance, ocr_token.group(0)))

            # OCRが数字や英字を同じ位置で認識した場合だけ採用する。
            repaired.append(min(candidates)[1] if candidates else char)
        native["text"] = "".join(repaired)
    return native_spans


def extract_page_lines(page):
    """座標順に行をまとめる。文字化けがあれば利用可能な場合だけ日本語OCRする。"""
    global OCR_AVAILABLE, OCR_WARNING_SHOWN
    spans = collect_spans(page)
    corrupt_count = count_corrupt_characters(spans)
    native_length = sum(len(span["text"]) for span in spans)
    corruption_ratio = corrupt_count / max(native_length, 1)

    # 少数の欠損は□に置き換え、ページ全体の欠損が多い場合だけOCRする。
    if (
        corrupt_count
        and corruption_ratio >= OCR_CORRUPTION_RATIO_THRESHOLD
        and OCR_AVAILABLE is not False
    ):
        try:
            # 読めるテキストは残し、文字化けした範囲だけOCRする（全面OCRより高速）。
            ocr_textpage = page.get_textpage_ocr(
                language="jpn", dpi=200, full=False
            )
            OCR_AVAILABLE = True
            ocr_spans = collect_spans(page, textpage=ocr_textpage)
            spans = repair_corrupt_spans(spans, ocr_spans)
        except (RuntimeError, OSError):
            OCR_AVAILABLE = False
            if not OCR_WARNING_SHOWN:
                print(
                    "[注意] 文字化けを検出しましたが日本語OCRを使えません。"
                    "Tesseractと日本語データ(jpn)があれば精度を改善できます。"
                )
                OCR_WARNING_SHOWN = True
            # OCRなしでも制御文字はCSVに残さず、判読不能位置として示す。
            spans = repair_corrupt_spans(spans, [])

    spans.sort(key=lambda item: (item["y0"], item["x0"]))
    rows = []
    for span in spans:
        # 同じ行とみなすY座標の許容差。ページを上から走査するため直近の行だけを見る。
        if rows and abs(span["y0"] - rows[-1]["y0"]) < 4.0:
            rows[-1]["spans"].append(span)
        else:
            rows.append({"y0": span["y0"], "spans": [span]})

    result = []
    for row in rows:
        parts = sorted(row["spans"], key=lambda item: item["x0"])
        raw_text = "".join(part["text"] for part in parts)
        text = raw_text.strip()
        has_control_marker = any(ord(char) < 32 for char in raw_text)
        if (text or has_control_marker) and not ("―" in text and len(text) <= 10):
            result.append(text if text else raw_text)
    return result


def restore_iroha_markers(lines):
    """（イ）〜（ホ）の範囲と設問内の穴の順番から、欠けたラベルを復元する。"""
    raw_text = "".join(lines)
    control = r"[\x00-\x1f]"
    match = re.search(rf"({control})[〜～~]({control})", raw_text)
    if not match:
        return [
            "".join("□" if ord(char) < 32 else char for char in line)
            for line in lines
        ]

    marker_map = {
        match.group(1): "（イ）",
        match.group(2): "（ホ）",
    }
    remaining_labels = iter(("ロ", "ハ", "ニ"))
    for char in raw_text[match.end():]:
        if ord(char) >= 32 or char in marker_map:
            continue
        try:
            marker_map[char] = f"（{next(remaining_labels)}）"
        except StopIteration:
            break

    restored = []
    for line in lines:
        output = []
        for char in line:
            if char in marker_map:
                output.append(marker_map[char])
            elif ord(char) < 32:
                output.append("□")
            else:
                output.append(char)
        restored.append("".join(output))
    return restored


def is_fill_in_question_page(lines):
    """年度や題材名ではなく、穴埋め問題の指示文に共通する表現を探す。"""
    text = normalize_for_match("".join(lines))

    has_blank_instruction = any(
        term in text for term in ("当てはまる", "あてはまる", "該当する")
    )
    has_blank_target = "空欄" in text or any(
        phrase in text
        for phrase in ("適切な語句", "適切な数値", "当てはまる語句", "当てはまる数値")
    )
    has_answer_instruction = any(
        term in text for term in ("解答欄", "語句から選び", "語句を選び")
    )
    return has_blank_instruction and has_blank_target and has_answer_instruction


def split_into_sections(lines):
    """問題・設問の見出しでページを分類単位に分ける。"""
    problem_starts = []
    subquestion_starts = []
    for index, line in enumerate(lines):
        normalized = unicodedata.normalize("NFKC", line).strip()
        if normalized.startswith(("【問題", "〔問題", "[問題", "［問題")):
            problem_starts.append(index)
        elif normalized.startswith(("〔設問", "[設問", "［設問")):
            subquestion_starts.append(index)

    if not problem_starts and not subquestion_starts:
        return [lines]

    # 先に問題ごとに分け、その問題内に設問見出しがあれば、問題文を
    # 最初の設問へ含めてから設問単位にする。
    if not problem_starts:
        problem_starts = [0]
    elif problem_starts[0] > 0:
        problem_starts.insert(0, 0)

    result = []
    for position, problem_start in enumerate(problem_starts):
        problem_end = (
            problem_starts[position + 1]
            if position + 1 < len(problem_starts)
            else len(lines)
        )
        problem_lines = lines[problem_start:problem_end]
        local_substarts = [
            index - problem_start
            for index in subquestion_starts
            if problem_start <= index < problem_end
        ]
        if not local_substarts:
            if problem_lines:
                result.append(problem_lines)
            continue

        prefix = problem_lines[:local_substarts[0]]
        for sub_position, sub_start in enumerate(local_substarts):
            sub_end = (
                local_substarts[sub_position + 1]
                if sub_position + 1 < len(local_substarts)
                else len(problem_lines)
            )
            section = problem_lines[sub_start:sub_end]
            if sub_position == 0:
                section = prefix + section
            if section:
                result.append(section)

    return result


def has_construction_experience_context(lines):
    """工事経験記述の設問に特有の文言をページ全体から判定する。"""
    text = normalize_for_match("".join(lines))
    has_question_heading = any(
        unicodedata.normalize("NFKC", line).strip().startswith(
            ("【問題", "〔問題", "[問題", "［問題", "〔設問", "[設問", "［設問")
        )
        for line in lines
    )
    has_experience_context = any(
        term in text
        for term in ("あなたが経験した", "経験した土木工事", "経験した工事")
    )
    has_experience_details = any(
        term in text
        for term in ("工事概要", "技術的課題", "工事現場における施工管理")
    )
    if not has_question_heading:
        return False
    return has_experience_context or ("工事概要" in text and has_experience_details)


def classify_section(lines, is_experience_page=False):
    """1つの設問部分を穴埋め・短文記述・工事経験記述に分類する。"""
    text = normalize_for_match("".join(lines))
    if is_fill_in_question_page(lines):
        return "fill_in"
    if is_experience_page:
        return "construction_experience"

    short_answer_terms = (
        "説明しなさい",
        "記述しなさい",
        "述べなさい",
        "答えなさい",
        "解答欄に記述",
        "解答欄に記入",
    )
    has_question_heading = any(
        unicodedata.normalize("NFKC", line).strip().startswith(
            ("【問題", "〔問題", "[問題", "［問題", "〔設問", "[設問", "［設問")
        )
        for line in lines
    )
    if has_question_heading and any(term in text for term in short_answer_terms):
        return "short_answer"

    return None


def is_experience_answer_instruction(line):
    """工事経験記述の必須・選択問題に関する案内文か判定する。"""
    text = normalize_for_match(line)
    return (
        ("必須問題" in text and "必ず解答してください" in text)
        or ("選択問題" in text and ("解答してください" in text or "です" in text))
        or ("選択し" in text and "解答してください" in text)
        or "解答用紙の選択欄" in text
        or re.fullmatch(r"必須問題", text) is not None
        or re.fullmatch(r"問題[0-9□▯]*で[、,。]*", text) is not None
        or "解答が無記載" in text
        or "記入漏れ" in text
        or "記述漏れ" in text
        or ("採点" in text and "対象" in text and "なりません" in text)
    )


def is_question_type_label(line):
    """設問に付く「必須問題」「選択問題」だけのラベルか判定する。"""
    text = normalize_for_match(line)
    return re.fullmatch(r"(?:必須問題|選択問題)(?:\(.*\))?", text) is not None


def make_output_basename(pdf_filename):
    """PDF名から「H27・2級」のようなCSV用ファイル名を作る。"""
    base_name = os.path.splitext(pdf_filename)[0]
    normalized_name = unicodedata.normalize("NFKC", base_name)
    year_match = re.search(r"(?i)(令和|平成|R|H)\s*([0-9０-９]+)", normalized_name)
    if not year_match:
        return base_name

    era, year = year_match.groups()
    era = {"令和": "R", "平成": "H"}.get(era, era.upper())
    year = unicodedata.normalize("NFKC", year)
    grade = get_grade(pdf_filename)
    return f"{era}{year}・{grade}"


def get_grade(pdf_filename):
    """PDF名から1級・2級を判定する。"""
    normalized_name = unicodedata.normalize("NFKC", pdf_filename)
    return "2級" if re.search(r"(?i)(?:2\s*(?:級|K|Q)|二級)", normalized_name) else "1級"


def western_year(pdf_filename):
    """和暦のPDF名から西暦年を返す。"""
    normalized_name = unicodedata.normalize("NFKC", pdf_filename)
    match = re.search(r"(?i)(令和|平成|R|H)\s*([0-9]+)", normalized_name)
    if not match:
        return None
    era, year = match.groups()
    year = int(year)
    if era in ("令和", "R", "r"):
        return 2018 + year
    return 1988 + year


def extract_page_figures(
    document, page, output_folder, output_basename, page_number
):
    """「下図」などの記述に対応する図だけを切り出して保存する。"""
    image_folder = os.path.join(output_folder, "images")
    page_area = page.rect.width * page.rect.height
    caption_pattern = re.compile(
        r"下記の図|上記の図|次の図|以下の図|下の図|上の図|下図|上図|次図|図に示した|図に示す|図のような|図を示す|図示した"
    )
    captions = []
    for block in page.get_text("dict").get("blocks", []):
        if block.get("type") != 0:
            continue
        text = "".join(
            span.get("text", "")
            for line in block.get("lines", [])
            for span in line.get("spans", [])
        )
        normalized_text = unicodedata.normalize("NFKC", text)
        for match in caption_pattern.finditer(normalized_text):
            phrase = match.group()
            direction = (
                "above" if phrase.startswith(("上図", "上の図", "上記の図"))
                else "below" if phrase.startswith(("下図", "下の図", "下記の図", "次図", "次の図", "以下の図"))
                else "nearest"
            )
            captions.append((pymupdf.Rect(block["bbox"]), direction))
    if not captions:
        return []

    candidates = []
    seen_xrefs = set()
    image_bboxes = []

    for image_info in page.get_image_info(xrefs=True):
        bbox = pymupdf.Rect(image_info["bbox"])
        image_area = bbox.width * bbox.height
        if image_area <= 0 or image_area >= page_area * 0.65:
            continue
        image_bboxes.append(bbox)

        xref = image_info.get("xref", 0)
        if xref and xref in seen_xrefs:
            continue
        if xref:
            seen_xrefs.add(xref)
            try:
                image_data = document.extract_image(xref)
                extension = image_data.get("ext", "png")
                image_bytes = image_data["image"]
            except (RuntimeError, ValueError):
                pixmap = page.get_pixmap(clip=bbox, dpi=180, alpha=False)
                extension = "png"
                image_bytes = pixmap.tobytes("png")
        else:
            pixmap = page.get_pixmap(clip=bbox, dpi=180, alpha=False)
            extension = "png"
            image_bytes = pixmap.tobytes("png")

        candidates.append({"bbox": bbox, "bytes": image_bytes, "extension": extension})

    # 試験PDFでは図が画像ではなく線・図形の集合として埋め込まれることがある。
    page_area = page.rect.width * page.rect.height
    for drawing_bbox in page.cluster_drawings(x_tolerance=6, y_tolerance=6):
        bbox = pymupdf.Rect(drawing_bbox) & page.rect
        area = bbox.width * bbox.height
        area_ratio = area / page_area if page_area else 0
        aspect_ratio = bbox.width / bbox.height if bbox.height else 0
        if (
            bbox.is_empty
            or area < 3500
            or area_ratio > 0.65
            or bbox.y0 < page.rect.y0 + page.rect.height * 0.12
            or bbox.width < 40
            or bbox.height < 35
            or not 0.15 <= aspect_ratio <= 6
        ):
            continue

        # 同じ場所の埋め込み画像を二重に候補へ加えない。
        overlaps_image = any(
            max(0, (bbox & image_bbox).width)
            * max(0, (bbox & image_bbox).height)
            / area
            > 0.5
            for image_bbox in image_bboxes
        )
        if overlaps_image:
            continue

        padding = 4
        crop = pymupdf.Rect(
            max(page.rect.x0, bbox.x0 - padding),
            max(page.rect.y0, bbox.y0 - padding),
            min(page.rect.x1, bbox.x1 + padding),
            min(page.rect.y1, bbox.y1 + padding),
        )
        pixmap = page.get_pixmap(clip=crop, dpi=180, alpha=False)
        candidates.append({"bbox": crop, "bytes": pixmap.tobytes("png"), "extension": "png"})

    selected = []
    used_candidates = set()
    for caption_bbox, direction in captions:
        ranked = []
        for candidate_index, candidate in enumerate(candidates):
            if candidate_index in used_candidates:
                continue
            bbox = candidate["bbox"]
            if direction == "below":
                vertical_gap = bbox.y0 - caption_bbox.y1
            elif direction == "above":
                vertical_gap = caption_bbox.y0 - bbox.y1
            else:
                vertical_gap = min(
                    abs(bbox.y0 - caption_bbox.y1),
                    abs(caption_bbox.y0 - bbox.y1),
                )
            if vertical_gap < -12 or vertical_gap > page.rect.height * 0.55:
                continue
            horizontal_gap = max(
                0, caption_bbox.x0 - bbox.x1, bbox.x0 - caption_bbox.x1
            )
            ranked.append((max(0, vertical_gap) + horizontal_gap * 0.5, candidate_index))

        if ranked:
            _, candidate_index = min(ranked)
            selected.append(candidates[candidate_index])
            used_candidates.add(candidate_index)

    figures = []
    if selected:
        os.makedirs(image_folder, exist_ok=True)
    for candidate in selected:
        image_filename = (
            f"{output_basename}_p{page_number:03d}_fig{len(figures) + 1:02d}."
            f"{candidate['extension']}"
        )
        with open(os.path.join(image_folder, image_filename), "wb") as image_file:
            image_file.write(candidate["bytes"])
        figures.append(
            {
                "image_id": f"{output_basename}_P{page_number:03d}_F{len(figures) + 1:02d}",
                "image_filename": os.path.join("images", image_filename),
            }
        )
    return figures


def extract_fill_in_questions():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    pdf_folder = os.path.join(script_dir, "pdf")
    output_folder = os.path.join(script_dir, "data")

    if not os.path.isdir(pdf_folder):
        os.makedirs(pdf_folder, exist_ok=True)
        print(f"'{pdf_folder}' フォルダを作成しました。中にPDFを入れてください。")
        return

    pdf_files = sorted(
        filename for filename in os.listdir(pdf_folder)
        if filename.lower().endswith(".pdf")
    )
    if not pdf_files:
        print(f"'{pdf_folder}' フォルダの中にPDFファイルが見つかりません。")
        return

    os.makedirs(output_folder, exist_ok=True)
    fieldnames = [
        "id", "grade", "category", "filename", "page_num", "problem_num",
        "image_id", "image_filename", "text",
    ]
    category_names = {
        "fill_in": "穴埋め問題",
        "short_answer": "短文記述問題",
        "construction_experience": "工事経験記述",
    }

    for filename in pdf_files:
        pdf_path = os.path.join(pdf_folder, filename)
        output_basename = make_output_basename(filename)
        grade = get_grade(filename)
        print(f"\n[問題を分類中] {filename}")

        extracted_rows = {category: [] for category in category_names}
        review_rows = []
        page_figures = {}
        problem_row_counts = {}
        next_problem_number = 1
        current_problem_number = None
        year = western_year(filename)
        with pymupdf.open(pdf_path) as document:
            for page_index, page in enumerate(document):
                page_figures[page_index + 1] = extract_page_figures(
                    document,
                    page,
                    output_folder,
                    output_basename,
                    page_index + 1,
                )
                lines = extract_page_lines(page)
                experience_page = has_construction_experience_context(lines)
                for section in split_into_sections(lines):
                    # 穴埋め用のラベルは、PDFの文字対応表が壊れて
                    # 制御文字として抽出されることがあるため、分類前に復元する。
                    section = restore_iroha_markers(section)
                    next_problem_number = normalize_problem_heading(
                        section, next_problem_number
                    )
                    category = classify_section(section, experience_page)
                    source_section_text = normalize_for_match("".join(section))
                    heading_match = next(
                        (
                            re.match(
                                r"^(?:【|〔|\[|［)問題\s*([0-9]+)",
                                unicodedata.normalize("NFKC", line).strip(),
                            )
                            for line in section
                            if re.match(
                                r"^(?:【|〔|\[|［)問題\s*[0-9]+",
                                unicodedata.normalize("NFKC", line).strip(),
                            )
                        ),
                        None,
                    )
                    if heading_match:
                        current_problem_number = int(heading_match.group(1))
                    if category == "construction_experience":
                        section = [
                            line for line in section
                            if not is_experience_answer_instruction(line)
                        ]
                    section = [
                        line for line in section
                        if not is_question_type_label(line)
                    ]
                    section_text = normalize_for_match("".join(section))
                    has_question_heading = any(
                        unicodedata.normalize("NFKC", line).strip().startswith(
                            ("【問題", "〔問題", "[問題", "［問題", "〔設問", "[設問", "［設問")
                        )
                        for line in section
                    )
                    if category is None and not has_question_heading:
                        continue

                    # 問題番号がPDFから読める場合は記録し、読めない場合も種別とページを残す。
                    match = re.search(r"問題([0-9０-９]+)", source_section_text)
                    problem_number = (
                        int(heading_match.group(1))
                        if heading_match
                        else (int(match.group(1)) if match else None)
                    )
                    if problem_number is None and category == "short_answer":
                        problem_number = current_problem_number
                    if problem_number is None:
                        problem_number = 1
                    problem_num = f"問題{problem_number}"
                    problem_key = str(problem_number) if problem_number is not None else None

                    for line in section:
                        row_number = None
                        if problem_key is not None:
                            row_number = problem_row_counts.get(problem_key, 0) + 1
                            problem_row_counts[problem_key] = row_number
                        row = {
                            "id": (
                                f"{year:04d}{problem_number:02d}{row_number:02d}"
                                if year is not None and problem_number is not None else ""
                            ),
                            "grade": grade,
                            "filename": filename,
                            "page_num": page_index + 1,
                            "problem_num": problem_num,
                            "image_id": "",
                            "image_filename": "",
                            "text": line,
                        }
                        if category is None:
                            review_rows.append(row)
                        else:
                            extracted_rows[category].append(row)

        output_csv_path = os.path.join(
            output_folder, f"{output_basename}.csv"
        )
        with open(output_csv_path, "w", encoding="utf-8-sig", newline="") as csv_file:
            writer = csv.DictWriter(csv_file, fieldnames=fieldnames)
            writer.writeheader()

            wrote_group = False
            linked_image_pages = set()
            for category, category_name in category_names.items():
                rows = extracted_rows[category]
                if not rows:
                    continue
                if wrote_group:
                    writer.writerow({})  # CSV上で分類ブロックの間を空ける
                for row in rows:
                    page_number = row["page_num"]
                    if page_number not in linked_image_pages:
                        figures = page_figures.get(page_number, [])
                        row["image_id"] = ";".join(
                            figure["image_id"] for figure in figures
                        )
                        row["image_filename"] = ";".join(
                            figure["image_filename"] for figure in figures
                        )
                        linked_image_pages.add(page_number)
                    writer.writerow({"category": category_name, **row})
                wrote_group = True

        row_count = sum(len(rows) for rows in extracted_rows.values())
        print(f"-> 出力完了: {output_csv_path} (抽出行数: {row_count}行)")

        # 自動判定できなかった設問がある場合だけ、確認用CSVを作る。
        if review_rows:
            review_path = os.path.join(
                output_folder, f"{output_basename}・要確認.csv"
            )
            with open(review_path, "w", encoding="utf-8-sig", newline="") as review_file:
                review_fields = [
                    "id", "grade", "filename", "page_num", "problem_num",
                    "image_id", "image_filename", "text",
                ]
                writer = csv.DictWriter(review_file, fieldnames=review_fields)
                writer.writeheader()
                linked_image_pages = set()
                for row in review_rows:
                    page_number = row["page_num"]
                    if page_number not in linked_image_pages:
                        figures = page_figures.get(page_number, [])
                        row["image_id"] = ";".join(
                            figure["image_id"] for figure in figures
                        )
                        row["image_filename"] = ";".join(
                            figure["image_filename"] for figure in figures
                        )
                        linked_image_pages.add(page_number)
                writer.writerows(review_rows)
            review_pages = sorted({row["page_num"] for row in review_rows})
            print(f"-> 要確認: {review_path} (ページ: {', '.join(map(str, review_pages))})")


if __name__ == "__main__":
    extract_fill_in_questions()


