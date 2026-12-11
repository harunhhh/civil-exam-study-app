"""編集途中の問題を既存の2ファイルCSV形式へ戻す。DBには書き込まない。"""

import csv
import io
from datetime import datetime, timedelta, timezone
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Field, Subfield
from app.schemas.import_workspace import CsvExportRequest
from scripts.check_llm_csv import (
    ANSWER_COLUMNS,
    LIST_SEPARATOR,
    QUESTION_COLUMNS,
    check,
    is_written_label,
)
from scripts.import_llm_csv import EXAM_SECTIONS, QUESTION_TYPES

JST = timezone(timedelta(hours=9))


def fail(title: str, message: str):
    raise HTTPException(400, f"{title}：{message}")


def joined(values: list[str], title: str, label: str) -> str:
    if any(LIST_SEPARATOR in value for value in values):
        fail(title, f"{label}の1項目内に区切り文字「｜」があるためCSVに戻せません。")
    return LIST_SEPARATOR.join(values)


def csv_text(columns: list[str], rows: list[dict]) -> str:
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    # Excelでも日本語が読めるUTF-8 BOM付き。
    return "\ufeff" + stream.getvalue()


def export_pair(db: Session, request: CsvExportRequest):
    fields = {item.field_id: item.name for item in db.scalars(select(Field))}
    subfields = {item.subfield_id: item for item in db.scalars(select(Subfield))}
    questions, answers, seen = [], [], set()
    image_names: dict[str, str] = {}
    extended = any(
        candidate.question.question_type == "choice"
        or (
            candidate.question.editor_state
            and (
                candidate.question.editor_state.get("formats")
                or candidate.question.editor_state.get("blank_formats")
            )
        )
        for candidate in request.candidates
    )
    for candidate in request.candidates:
        q = candidate.question
        title = f"{q.grade}級・{q.year}年度・問題{q.number}"
        key = (q.grade, q.year, q.number)
        if key in seen:
            fail(title, "級・年度・問題番号が重複しています。")
        seen.add(key)
        if q.field_id is not None and q.field_id not in fields:
            fail(title, "大分類を選び直してください。")
        subfield = subfields.get(q.subfield_id)
        if q.subfield_id and (subfield is None or subfield.field_id != q.field_id):
            fail(title, "小分類を選び直してください。")
        source = candidate.csv_source
        try:
            originals = {int(row["sub_number"]): row for row in source.questions} if source else {}
        except (KeyError, ValueError):
            fail(title, "元CSVの小問情報を確認してください。CSVを取り込み直してください。")
        formats = (q.editor_state or {}).get("formats", {})
        category = next(name for name, kind in QUESTION_TYPES.items() if kind == q.question_type)
        shared = {
            "grade": q.grade,
            "year": q.year,
            "number": q.number,
            "category": category,
            "exam_section": next(
                (name for name, value in EXAM_SECTIONS.items() if value == q.exam_section), ""
            ),
            "field": fields.get(q.field_id, ""),
            "subfield": subfield.name if subfield else "",
        }
        if not shared["exam_section"]:
            fail(title, "必須・選択の試験区分を選んでから出力してください。")
        choices = [blank.choices or [] for blank in q.blanks if not is_written_label(blank.label)]
        if (
            not formats
            and q.question_type != "choice"
            and choices
            and any(choice != choices[0] for choice in choices)
        ):
            fail(
                title,
                "現在のCSVは大問共通の語群です。解答ごとに異なる選択肢は出力できません。選択肢を統一してください。",
            )
        bank = joined(choices[0] if choices and not formats else [], title, "選択肢")

        def images(items, title=title):
            result = []
            for image in items or []:
                name = PurePosixPath(image.image_path).name
                if name in image_names and image_names[name] != image.image_path:
                    fail(title, "同名で異なる画像があります。画像を保存してから出力してください。")
                image_names[name] = image.image_path
                result.append(name)
            return joined(result, title, "画像ファイル名")

        subs = {sub.number: sub.text for sub in q.sub_questions or []}
        texts = {0: q.text, **subs}
        # 旧形式の「前文自体に空欄がある問題」もCSVの前文/小問の規則へ変換する。
        moved_common = "{{" in q.text and q.question_type != "short_answer"
        common_sub = max(subs, default=0) + 1 if moved_common else 0
        if moved_common:
            texts[0] = "次の問いに答えなさい。"
            texts[common_sub] = q.text
        for number, text in sorted(texts.items()):
            row = {column: "" for column in QUESTION_COLUMNS}
            row.update(originals.get(number, {}))
            row.update(shared)
            if extended:
                row["question_format"] = formats.get(str(number), q.question_type)
            row.update(
                sub_number=number,
                text=text,
                word_bank=bank if number == 0 else "",
                image_file=images(
                    [
                        image
                        for image in q.images or []
                        if (image.sub_question_number or 0) == number
                    ]
                ),
            )
            if number == 0:
                original_source = originals.get(0, {}).get("source", "")
                row["source"] = (
                    original_source if q.source == original_source[:255] else q.source or ""
                )
                if not source:
                    row["note"] = q.classification_note or ""
            questions.append(row)
        short_subs = set()
        for blank in q.blanks:
            number = blank.sub_question_number or 0
            if number == 0 and moved_common:
                number = common_sub
            if number not in texts:
                fail(title, f"解答（{blank.label}）に対応する小問がありません。")
            kind = (
                (q.editor_state or {})
                .get("blank_formats", {})
                .get(blank.label, formats.get(str(blank.sub_question_number or 0), q.question_type))
            )
            if not formats and kind == "short_answer":
                if number in short_subs:
                    fail(
                        title,
                        "現在のCSVでは同じ小問に記述の解答行を複数作れません。模範解答を1つにまとめ、回答数・別解を設定してください。",
                    )
                short_subs.add(number)
            row = {column: "" for column in [*ANSWER_COLUMNS, "image_file"]}
            if source:
                row.update(source.answers.get(blank.label, {}))
            written = kind in {"short_answer", "experience"} or is_written_label(blank.label)
            row.update(
                grade=q.grade,
                year=q.year,
                number=q.number,
                sub_number=number,
                label="" if kind in {"short_answer", "experience"} else blank.label,
                correct_answer=blank.correct_answer,
                alt_answers=joined(blank.alt_answers, title, "別解"),
                answer_count=(blank.answer_count or "") if written else "",
                key_points=joined(blank.key_points or [], title, "採点ポイント") if written else "",
                explanation=candidate.explanations.get(blank.label, ""),
                image_file=images(
                    [image for image in blank.images or [] if image.purpose == "explanation"]
                ),
                alternative_image_file=images(
                    [image for image in blank.images or [] if image.purpose == "alternative"]
                ),
            )
            if extended:
                row["choices"] = joined(blank.choices or [], title, "選択肢")
                row["app_label"] = blank.label
                row["question_format"] = (
                    (q.editor_state or {}).get("blank_formats", {}).get(blank.label, "")
                )
            if kind != "correction":
                row["underlined"] = ""
            elif not row["underlined"]:
                fail(title, f"解答（{blank.label}）の下線部の語句を入力してください。")
            answers.append(row)
    now_str = datetime.now(JST).strftime("%Y-%m-%d %H:%M:%S")
    for q_row in questions:
        q_row["updated_at"] = now_str
    for a_row in answers:
        a_row["updated_at"] = now_str

    q_columns = [*QUESTION_COLUMNS, *(["question_format"] if extended else []), "updated_at"]
    a_columns = [
        *ANSWER_COLUMNS,
        "image_file",
        "alternative_image_file",
        *(["choices", "app_label", "question_format"] if extended else []),
        "updated_at",
    ]
    question_csv = csv_text(q_columns, questions)
    answer_csv = csv_text(a_columns, answers)
    # 再取り込みできないCSVをダウンロードさせない。元ファイルもDBも変更しない。
    with TemporaryDirectory(prefix="shikaku-export-") as folder:
        paths = [Path(folder) / "問題.csv", Path(folder) / "答え.csv"]
        for path, text in zip(paths, [question_csv, answer_csv], strict=True):
            path.write_text(text, encoding="utf-8", newline="")
        report = check([str(path) for path in paths])
    if report.errors:
        raise HTTPException(
            400, "CSV出力内容を確認してください。\n" + "\n".join(report.errors[:20])
        )
    keys = {(q.question.grade, q.question.year) for q in request.candidates}
    prefix = "編集済み"
    if len(keys) == 1:
        grade, year = next(iter(keys))
        prefix = f"{year}_{grade}級_編集済み"
    question_filename = f"{prefix}_問題.csv"
    answer_filename = f"{prefix}_答え.csv"
    return {
        "question_csv": question_csv,
        "answer_csv": answer_csv,
        "question_filename": question_filename,
        "answer_filename": answer_filename,
        "question_count": len(request.candidates),
        "answer_count": len(answers),
        "warnings": report.warnings,
        "image_files": sorted(image_names),
    }
