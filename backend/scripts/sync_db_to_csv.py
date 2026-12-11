"""DB の問題・解答データを、保存している CSV ファイル（問題・答え）に上書き同期する（F28）。

上書き時に各行の「updated_at」（更新日時）列に現在日時（JST）を記入する。

使い方:
    python -m scripts.sync_db_to_csv --dir data/import/llm
    python -m scripts.sync_db_to_csv --dir data/import/pairs
    python -m scripts.sync_db_to_csv --grade 2 --year 2023 --question-csv data/import/llm/R5_2級_問題.csv --answer-csv data/import/llm/R5_2級_答え.csv
    python -m scripts.sync_db_to_csv --dir data/import/llm --dry-run
"""

import argparse
import csv
import io
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path, PurePosixPath

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_engine
from app.models import (
    AltAnswer,
    Blank,
    BlankImage,
    Choice,
    Explanation,
    Field,
    KeyPoint,
    Question,
    QuestionImage,
    Subfield,
    SubQuestion,
)
from scripts.check_llm_csv import (
    ANSWER_COLUMNS,
    LIST_SEPARATOR,
    QUESTION_COLUMNS,
    is_written_label,
)
from scripts.import_llm_csv import EXAM_SECTIONS, QUESTION_TYPES

JST = timezone(timedelta(hours=9))


def year_to_era(year: int) -> str:
    if year >= 2019:
        return f"R{year - 2018}"
    elif year >= 1989:
        return f"H{year - 1988}"
    return str(year)


def write_csv_with_bom(path: Path, columns: list[str], rows: list[dict]) -> None:
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    path.write_text("\ufeff" + stream.getvalue(), encoding="utf-8", newline="")


def sync_questions_to_csv(
    db: Session,
    grade: int,
    year: int,
    question_csv_path: Path,
    answer_csv_path: Path,
    *,
    dry_run: bool = False,
    now: datetime | None = None,
) -> dict:
    now_dt = now or datetime.now(JST)
    now_str = now_dt.strftime("%Y-%m-%d %H:%M:%S")

    # DBから該当の級・年度の問題を取得（大問番号順）
    questions = db.scalars(
        select(Question)
        .where(
            Question.grade == grade,
            Question.year == year,
            Question.deleted_at.is_(None),
        )
        .order_by(Question.number)
    ).all()

    if not questions:
        return {
            "grade": grade,
            "year": year,
            "question_count": 0,
            "answer_count": 0,
            "skipped": True,
            "reason": "DBに対象の問題がありません。",
        }

    fields_map = {item.field_id: item.name for item in db.scalars(select(Field))}
    subfields_map = {item.subfield_id: item.name for item in db.scalars(select(Subfield))}

    # 既存のCSVがある場合、元のメモ・出典・照合者情報を引き継ぐ
    existing_q_rows: dict[tuple[int, int], dict] = {}
    if question_csv_path.exists():
        try:
            text = question_csv_path.read_text(encoding="utf-8-sig")
            reader = csv.DictReader(text.splitlines())
            for row in reader:
                try:
                    num = int(row["number"])
                    sub = int(row["sub_number"])
                    existing_q_rows[(num, sub)] = row
                except (KeyError, ValueError):
                    continue
        except (OSError, UnicodeDecodeError, csv.Error):
            pass

    existing_a_rows: dict[tuple[int, int, str], dict] = {}
    if answer_csv_path.exists():
        try:
            text = answer_csv_path.read_text(encoding="utf-8-sig")
            reader = csv.DictReader(text.splitlines())
            for row in reader:
                try:
                    num = int(row["number"])
                    sub = int(row["sub_number"])
                    lbl = row.get("label", "")
                    existing_a_rows[(num, sub, lbl)] = row
                except (KeyError, ValueError):
                    continue
        except (OSError, UnicodeDecodeError, csv.Error):
            pass

    q_out_rows = []
    a_out_rows = []

    for q in questions:
        category_name = next(
            (k for k, v in QUESTION_TYPES.items() if v == q.question_type), "穴埋め"
        )
        exam_section_name = next(
            (k for k, v in EXAM_SECTIONS.items() if v == q.exam_section), "必須問題"
        )
        field_name = fields_map.get(q.field_id, "")
        subfield_name = subfields_map.get(q.subfield_id, "")

        sub_questions = db.scalars(
            select(SubQuestion)
            .where(
                SubQuestion.question_id == q.question_id,
                SubQuestion.archived.is_(False),
            )
            .order_by(SubQuestion.number)
        ).all()

        blanks = db.scalars(
            select(Blank)
            .where(
                Blank.question_id == q.question_id,
                Blank.archived.is_(False),
            )
            .order_by(Blank.blank_id)
        ).all()

        # 画像の取得
        q_images = db.scalars(
            select(QuestionImage).where(QuestionImage.question_id == q.question_id)
        ).all()

        # 語群（選択肢）の収集
        all_choices = []
        for b in blanks:
            b_choices = db.scalars(
                select(Choice.text).where(Choice.blank_id == b.blank_id).order_by(Choice.choice_id)
            ).all()
            if b_choices and not is_written_label(b.label):
                all_choices = list(b_choices)
                break
        word_bank_str = LIST_SEPARATOR.join(all_choices)

        # 前文行（sub_number = 0）
        q_zero_orig = existing_q_rows.get((q.number, 0), {})
        q_zero_images = [
            PurePosixPath(img.image_path).name for img in q_images if not img.sub_question_id
        ]
        q_zero_row = {col: "" for col in QUESTION_COLUMNS}
        q_zero_row.update(
            grade=q.grade,
            year=q.year,
            number=q.number,
            sub_number=0,
            category=category_name,
            exam_section=exam_section_name,
            field=field_name,
            subfield=subfield_name,
            text=q.text,
            word_bank=word_bank_str,
            figure=q_zero_orig.get("figure", ""),
            image_file=LIST_SEPARATOR.join(q_zero_images),
            answer_sheet=q_zero_orig.get("answer_sheet", ""),
            source=q.source or q_zero_orig.get("source", ""),
            note=q.classification_note or q_zero_orig.get("note", ""),
            checked_by=q_zero_orig.get("checked_by", ""),
            updated_at=now_str,
        )
        q_out_rows.append(q_zero_row)

        # 小問行（sub_number = 1, 2, ...）
        for sq in sub_questions:
            sq_orig = existing_q_rows.get((q.number, sq.number), {})
            sq_images = [
                PurePosixPath(img.image_path).name
                for img in q_images
                if img.sub_question_id == sq.sub_question_id
            ]
            sq_row = {col: "" for col in QUESTION_COLUMNS}
            sq_row.update(
                grade=q.grade,
                year=q.year,
                number=q.number,
                sub_number=sq.number,
                category=category_name,
                exam_section=exam_section_name,
                field=field_name,
                subfield=subfield_name,
                text=sq.text,
                word_bank="",
                figure=sq_orig.get("figure", ""),
                image_file=LIST_SEPARATOR.join(sq_images),
                answer_sheet=sq_orig.get("answer_sheet", ""),
                source=sq_orig.get("source", ""),
                note=sq_orig.get("note", ""),
                checked_by=sq_orig.get("checked_by", ""),
                updated_at=now_str,
            )
            q_out_rows.append(sq_row)

        # 答え行
        sq_id_to_num = {sq.sub_question_id: sq.number for sq in sub_questions}
        for b in blanks:
            sub_num = sq_id_to_num.get(b.sub_question_id, 0)
            a_orig = existing_a_rows.get((q.number, sub_num, b.label), {})

            # 別解
            alts = db.scalars(
                select(AltAnswer.text)
                .where(AltAnswer.blank_id == b.blank_id)
                .order_by(AltAnswer.alt_answer_id)
            ).all()

            # 採点ポイント
            kps = db.scalars(
                select(KeyPoint.text)
                .where(KeyPoint.blank_id == b.blank_id)
                .order_by(KeyPoint.display_order)
            ).all()

            # 解説
            latest_exp = db.scalar(
                select(Explanation.body)
                .where(Explanation.blank_id == b.blank_id)
                .order_by(Explanation.explanation_id.desc())
                .limit(1)
            )

            # 画像
            b_images = db.scalars(select(BlankImage).where(BlankImage.blank_id == b.blank_id)).all()
            exp_images = [
                PurePosixPath(img.image_path).name
                for img in b_images
                if img.purpose == "explanation"
            ]
            alt_images = [
                PurePosixPath(img.image_path).name
                for img in b_images
                if img.purpose == "alternative"
            ]

            is_written = q.question_type in {"short_answer", "experience"} or is_written_label(
                b.label
            )
            ans_row = {col: "" for col in ANSWER_COLUMNS}
            ans_row.update(
                grade=q.grade,
                year=q.year,
                number=q.number,
                sub_number=sub_num,
                label="" if q.question_type in {"short_answer", "experience"} else b.label,
                correct_answer=b.correct_answer,
                alt_answers=LIST_SEPARATOR.join(alts),
                underlined=a_orig.get("underlined", ""),
                answer_count=str(b.answer_count) if b.answer_count and is_written else "",
                key_points=LIST_SEPARATOR.join(kps) if is_written else "",
                explanation=latest_exp or a_orig.get("explanation", ""),
                source=a_orig.get("source", ""),
                note=a_orig.get("note", ""),
                image_file=LIST_SEPARATOR.join(exp_images),
                alternative_image_file=LIST_SEPARATOR.join(alt_images),
                updated_at=now_str,
            )
            a_out_rows.append(ans_row)

    q_columns = [*QUESTION_COLUMNS, "updated_at"]
    a_columns = [
        *ANSWER_COLUMNS,
        "image_file",
        "alternative_image_file",
        "updated_at",
    ]

    if not dry_run:
        question_csv_path.parent.mkdir(parents=True, exist_ok=True)
        answer_csv_path.parent.mkdir(parents=True, exist_ok=True)
        write_csv_with_bom(question_csv_path, q_columns, q_out_rows)
        write_csv_with_bom(answer_csv_path, a_columns, a_out_rows)

    return {
        "grade": grade,
        "year": year,
        "question_count": len(q_out_rows),
        "answer_count": len(a_out_rows),
        "question_csv": str(question_csv_path),
        "answer_csv": str(answer_csv_path),
        "updated_at": now_str,
        "dry_run": dry_run,
    }


def find_or_default_csv_paths(base_dir: Path, grade: int, year: int) -> tuple[Path, Path]:
    era = year_to_era(year)
    patterns = [
        (f"{era}_{grade}級_問題.csv", f"{era}_{grade}級_答え.csv"),
        (f"{year}_{grade}級_問題.csv", f"{year}_{grade}級_答え.csv"),
    ]
    for q_pat, a_pat in patterns:
        q_path = base_dir / q_pat
        a_path = base_dir / a_pat
        if q_path.exists() or a_path.exists():
            return q_path, a_path
    # 見つからない場合はデフォルトの命名
    return base_dir / f"{era}_{grade}級_問題.csv", base_dir / f"{era}_{grade}級_答え.csv"


def main():
    parser = argparse.ArgumentParser(
        description="DBの問題データをCSVに上書き同期し、更新日時を記録する（F28）"
    )
    parser.add_argument("--dir", type=Path, help="CSVファイルを検索・保存するディレクトリ")
    parser.add_argument("--question-csv", type=Path, help="上書きする問題CSVファイルパス")
    parser.add_argument("--answer-csv", type=Path, help="上書きする答えCSVファイルパス")
    parser.add_argument("--grade", type=int, choices=[1, 2], help="同期する級")
    parser.add_argument("--year", type=int, help="同期する年度（西暦）")
    parser.add_argument("--dry-run", action="store_true", help="ファイルに書き込まず確認のみ実行")
    args = parser.parse_args()

    engine = get_engine()
    with Session(engine) as db:
        if args.question_csv and args.answer_csv:
            if not args.grade or not args.year:
                print(
                    "エラー: --question-csv と --answer-csv を指定する場合は --grade と --year も指定してください。",
                    file=sys.stderr,
                )
                sys.exit(1)
            targets = [(args.grade, args.year, args.question_csv, args.answer_csv)]
        elif args.dir:
            base_dir = args.dir
            if not base_dir.exists():
                print(f"エラー: ディレクトリ '{base_dir}' が存在しません。", file=sys.stderr)
                sys.exit(1)
            # DBに存在するすべての (grade, year) の組を検索
            query = (
                select(Question.grade, Question.year)
                .where(Question.deleted_at.is_(None))
                .distinct()
            )
            if args.grade:
                query = query.where(Question.grade == args.grade)
            if args.year:
                query = query.where(Question.year == args.year)
            pairs = db.execute(query).all()
            targets = []
            for g, y in pairs:
                q_p, a_p = find_or_default_csv_paths(base_dir, g, y)
                targets.append((g, y, q_p, a_p))
        else:
            print(
                "エラー: --dir または (--question-csv, --answer-csv) を指定してください。",
                file=sys.stderr,
            )
            sys.exit(1)

        print(f"同期対象: {len(targets)}組のCSV")
        for g, y, q_path, a_path in targets:
            era = year_to_era(y)
            res = sync_questions_to_csv(db, g, y, q_path, a_path, dry_run=args.dry_run)
            if res.get("skipped"):
                print(f"  [{era} {g}級] スキップ: {res['reason']}")
            else:
                action = "[dry-run] 上書き予定" if args.dry_run else "上書き完了"
                print(
                    f"  [{era} {g}級] {action}: 問題{res['question_count']}行, 答え{res['answer_count']}行 -> {q_path.name}, {a_path.name} (更新日時: {res['updated_at']})"
                )


if __name__ == "__main__":
    main()
