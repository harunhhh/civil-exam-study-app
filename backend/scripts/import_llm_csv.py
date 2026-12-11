"""LLM で書き起こした問題 CSV・答え CSV を DB に取り込む。

使い方（backend フォルダで）:
    python -m scripts.import_llm_csv ..\\data\\import\\llm            # フォルダの中の組をすべて
    python -m scripts.import_llm_csv 問題.csv 答え.csv               # 1組だけ
    python -m scripts.import_llm_csv ..\\data\\import\\llm --dry-run  # 書き込まずに結果だけ見る

- 先に check_llm_csv と同じチェックをして、エラーが1つでもあれば何も入れない
- 全部の問題を1回でまとめて保存する。途中で1問でも失敗したら、何も入れない
- 同じ級・年度・番号の問題がすでにあれば上書きする（CSV が正しい内容という扱い）。
  ただし、分類の確認状態と図は、画面で直したものを残すため、CSV の image_file が空なら今の図のまま
- 経験記述と、答えが1つもない問題は入れない（理由を表示する）
CSV の形は docs/import/llm-csv-guide.md。
"""

import argparse
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_engine
from app.models import Explanation, Field, Question, Subfield
from app.schemas.questions import QuestionInput
from app.services.image_files import forget_stale, remove_unused_files
from app.services.questions import save_question
from scripts.check_llm_csv import (
    ANSWER_COLUMNS,
    LIST_SEPARATOR,
    OPTIONAL_ANSWER_COLUMNS,
    OPTIONAL_QUESTION_COLUMNS,
    QUESTION_COLUMNS,
    Report,
    check,
    is_written_label,
    pairs_in,
    read_rows,
)

QUESTION_TYPES = {
    "穴埋め": "fill_in",
    "誤りを正す": "correction",
    "短文記述": "short_answer",
    "経験記述": "experience",
    "4択問題": "choice",
    "四肢択一": "choice",
}
EXAM_SECTIONS = {
    "必須問題": "required",
    "オリジナル問題": "original",
    "選択問題(1)": "elective_1",
    "選択問題(2)": "elective_2",
    "選択問題": "elective",
}
# classification_note の上限（QuestionInput と同じ）
NOTE_LIMIT = 2000


@dataclass
class Result:
    imported: list[str] = field(default_factory=list)
    updated: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    removed_files: int = 0


def split_list(value: str) -> list[str]:
    return [item.strip() for item in value.split(LIST_SEPARATOR) if item.strip()]


def short_answer_label(sub: int) -> str:
    """記述の空欄の記号。小問がなければ「解答」、小問があれば ⑴ ⑵ …（20まで）。"""
    return "解答" if sub == 0 else chr(0x2474 + sub - 1)


def load_pairs(paths: list[str]) -> list[tuple[Path, Path]]:
    if len(paths) == 1 and Path(paths[0]).is_dir():
        return pairs_in(Path(paths[0]), Report())
    return [(Path(paths[0]), Path(paths[1]))]


def group_rows(pairs: list[tuple[Path, Path]]):
    """(級, 年度, 番号) ごとに、問題の行と答えの行をまとめる。"""
    questions, answers = defaultdict(list), defaultdict(list)
    for question_path, answer_path in pairs:
        report = Report()
        for _, row in read_rows(question_path, QUESTION_COLUMNS, report, OPTIONAL_QUESTION_COLUMNS):
            questions[(int(row["grade"]), int(row["year"]), int(row["number"]))].append(row)
        for _, row in read_rows(answer_path, ANSWER_COLUMNS, report, OPTIONAL_ANSWER_COLUMNS):
            answers[(int(row["grade"]), int(row["year"]), int(row["number"]))].append(row)
    return questions, answers


def classification_ids(db: Session, field_name: str, subfield_name: str):
    if not field_name:
        return None, None
    found = db.scalar(select(Field).where(Field.name == field_name))
    if found is None:
        raise ValueError(
            f"大分類「{field_name}」が DB にありません。分類の初期データを確認してください。"
        )
    if not subfield_name:
        return found.field_id, None
    sub = db.scalar(
        select(Subfield).where(Subfield.field_id == found.field_id, Subfield.name == subfield_name)
    )
    if sub is None:
        raise ValueError(
            f"小分類「{subfield_name}」が DB にありません。分類の初期データを確認してください。"
        )
    return found.field_id, sub.subfield_id


def build_note(rows: list[dict]) -> str | None:
    """前文の note、図の説明、小問の note を1つの文にまとめる。"""
    lead = rows[0]
    parts = []
    if lead["note"]:
        parts.append(lead["note"])
    if lead["figure"]:
        parts.append(f"図：{lead['figure']}")
    for row in rows[1:]:
        if row["note"]:
            parts.append(f"小問{row['sub_number']}：{row['note']}")
    note = "／".join(parts)
    if len(note) > NOTE_LIMIT:
        note = note[: NOTE_LIMIT - 1] + "…"
    return note or None


def image_inputs(value: str) -> list[dict]:
    """image_file（「｜」区切りのファイル名）を、図の入力にする。ラベルは付けない。"""
    return [{"image_path": f"images/{name}"} for name in split_list(value)]


def question_formats(rows):
    mixed = len({row["category"] for row in rows}) > 1
    return {
        int(row["sub_number"]): row.get("question_format") or QUESTION_TYPES[row["category"]]
        for row in rows
        if mixed or row.get("question_format")
    }


def build_blanks(
    question_type: str, word_bank: list[str], answer_rows: list[dict], formats=None
) -> list[dict]:
    blanks = []
    for row in answer_rows:
        sub = int(row["sub_number"])
        blank = {
            "correct_answer": row["correct_answer"],
            "alt_answers": split_list(row["alt_answers"]),
            "sub_question_number": sub or None,
        }
        if row["image_file"]:
            blank["images"] = image_inputs(row["image_file"])
        if row.get("alternative_image_file"):
            blank.setdefault("images", []).extend(
                {**image, "purpose": "alternative"}
                for image in image_inputs(row["alternative_image_file"])
            )
        kind = row.get("question_format") or (formats or {}).get(sub, question_type)
        if kind in {"short_answer", "experience"} or is_written_label(row["label"]):
            # 記述。穴埋めの中の記述の設問（記号が 記述1 など）は、記号をそのまま使い、選択肢を付けない
            blank["label"] = row.get("app_label") or row["label"] or short_answer_label(sub)
            blank["answer_count"] = int(row["answer_count"]) if row["answer_count"] else None
            blank["key_points"] = split_list(row["key_points"])
        elif kind == "choice":
            blank["label"] = row.get("app_label") or row["label"] or short_answer_label(sub)
            blank["choices"] = split_list(row.get("choices", "")) or word_bank or None
        else:
            blank["label"] = row["label"]
            # 2級の語群は、その大問のすべての空欄の選択肢にする。1級は語群がなく記入式
            blank["choices"] = split_list(row.get("choices", "")) or word_bank or None
        blanks.append(blank)
    return blanks


def import_problem(
    db: Session, key, rows: list[dict], answer_rows: list[dict], now, result: Result
):
    grade, year, number = key
    name = f"{grade}級 {year}年度 問題{number}"
    rows = sorted(rows, key=lambda r: int(r["sub_number"]))
    # 空欄は小問の順に。同じ小問の中は答え CSV の順のまま（イ・ロ… の順に書いてある）
    answer_rows = sorted(answer_rows, key=lambda r: int(r["sub_number"]))
    lead = rows[0]
    if all(row["category"] == "経験記述" for row in rows) and not any(
        row.get("question_format") for row in rows
    ):
        result.skipped.append(f"{name}: 経験記述は DB の対象外")
        return
    if not answer_rows:
        result.skipped.append(f"{name}: 答えが1つもない（空欄のない問題は登録できない）")
        return
    question_type = QUESTION_TYPES[lead["category"]]
    if question_type == "experience":
        question_type = "short_answer"
    field_id, subfield_id = classification_ids(db, lead["field"], lead["subfield"])
    all_choice = all(
        (r.get("question_format") or QUESTION_TYPES.get(r["category"])) == "choice" for r in rows
    )
    if all_choice:
        result.skipped.append(
            f"{name}: 一次の4択問題はfirst_exam_questionsへの登録が必要です。二次用CSVからは登録しません。"
        )
        return

    existing = db.scalar(
        select(Question).where(
            Question.grade == grade,
            Question.year == year,
            Question.number == number,
        )
    )
    values = {
        "grade": grade,
        "year": year,
        "number": number,
        "field_id": field_id,
        "subfield_id": subfield_id,
        "text": lead["text"],
        "question_type": question_type,
        "classification_note": build_note(rows),
        "exam_section": EXAM_SECTIONS.get(lead["exam_section"]),
        "source": lead["source"][:255] or None,
        "sub_questions": [
            {"number": int(r["sub_number"]), "text": r["text"]}
            for r in rows
            if r["sub_number"] != "0"
        ],
        "blanks": build_blanks(
            question_type,
            split_list(lead["word_bank"]),
            answer_rows,
            question_formats(rows),
        ),
        **(
            {
                "editor_state": {
                    "formats": {str(key): value for key, value in question_formats(rows).items()}
                }
            }
            if question_formats(rows)
            else {}
        ),
    }
    blank_formats = {
        blank["label"]: row["question_format"]
        for blank, row in zip(values["blanks"], answer_rows, strict=True)
        if row.get("question_format")
    }
    if blank_formats:
        values.setdefault("editor_state", {})["blank_formats"] = blank_formats
    if any(row["image_file"] for row in rows):
        # 各CSV行の小問への所属を保持する。
        values["images"] = [
            {**image, "sub_question_number": int(row["sub_number"]) or None}
            for row in rows
            for image in image_inputs(row["image_file"])
        ]
    if existing is None or existing.deleted_at is not None:
        # 新しく入れる問題だけ、確認状態を決める。上書きのときは画面で直した状態を残す
        needs_review = (lead["figure"] and not lead["image_file"]) or field_id is None
        values["classification_status"] = "needs_review" if needs_review else "unchecked"
    try:
        payload = QuestionInput(**values)
    except ValidationError as error:
        raise ValueError(f"{name}: {error.errors()[0]['msg']}") from None
    question_id = existing.question_id if existing and existing.deleted_at is None else None
    try:
        saved = save_question(db, payload, question_id, commit_changes=False)
    except HTTPException as error:
        raise ValueError(f"{name}: {error.detail}") from None
    add_explanations(db, saved, answer_rows, question_type, now)
    (result.updated if question_id else result.imported).append(name)


def add_explanations(db: Session, saved: dict, answer_rows: list[dict], question_type, now):
    """解説があれば足す。いちばん新しい解説と同じなら足さない（入れ直しで履歴が増えないように）。"""
    blank_ids = {}
    for blank in saved["blanks"]:
        blank_ids[blank["label"]] = (blank["blank_id"], blank["explanation"])
    for row in answer_rows:
        if not row["explanation"]:
            continue
        label = (
            row.get("app_label") or short_answer_label(int(row["sub_number"]))
            if question_type == "short_answer"
            else row["label"]
        )
        blank_id, latest = blank_ids[label]
        if latest != row["explanation"]:
            db.add(Explanation(blank_id=blank_id, body=row["explanation"], updated_at=now))


def run(db: Session, paths: list[str], *, dry_run=False) -> Result:
    report = check(paths)
    if report.errors:
        raise ValueError(
            "CSV にエラーがあるため、取り込みませんでした。\n"
            + "\n".join(report.errors)
            + "\npython -m scripts.check_llm_csv で確認してください。"
        )
    result = Result(warnings=list(report.warnings))
    questions, answers = group_rows(load_pairs(paths))
    now = datetime.now(UTC)
    try:
        for key in sorted(questions):
            import_problem(db, key, questions[key], answers.get(key, []), now, result)
        if dry_run:
            db.rollback()
            forget_stale(db)
        else:
            db.commit()
            # 図を置き換えて使われなくなった画像ファイルを消す
            result.removed_files = remove_unused_files(db)
    except Exception:
        db.rollback()
        forget_stale(db)
        raise
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="LLM で書き起こした CSV を DB に取り込む")
    parser.add_argument("paths", nargs="+", help="フォルダ、または 問題CSV と 答えCSV")
    parser.add_argument("--dry-run", action="store_true", help="DB に書き込まずに結果だけ表示する")
    args = parser.parse_args(argv)
    if len(args.paths) not in (1, 2):
        parser.error("フォルダを1つ、または 問題CSV と 答えCSV の2つを渡してください。")
    with Session(get_engine()) as db:
        try:
            result = run(db, args.paths, dry_run=args.dry_run)
        except ValueError as error:
            print(f"エラー  {error}")
            print("何も取り込んでいません。")
            return 1
    for line in result.skipped:
        print(f"入れない  {line}")
    for line in result.warnings:
        print(f"確認      {line}")
    head = "（--dry-run のため書き込んでいません）" if args.dry_run else ""
    print(
        f"新しく入れた {len(result.imported)} 問、上書き {len(result.updated)} 問、"
        f"入れない {len(result.skipped)} 問{head}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
