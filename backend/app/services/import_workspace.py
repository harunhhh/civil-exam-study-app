"""2つのCSVをキーで照合し、確認した大問1件と画像・解説を一括登録する。"""

from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.image_paths import resolve_image_file
from app.db import database_url
from app.models import Blank, Explanation, Field, Question, Subfield, SubQuestion
from app.schemas.import_workspace import RegisterCandidate
from app.schemas.questions import QuestionInput
from app.services.database import SAVE_CONFLICT_MESSAGE, commit
from app.services.image_files import forget_stale, remove_unused_files
from app.services.images import save_upload
from app.services.questions import public_question, save_question
from scripts.check_llm_csv import ANSWER_COLUMNS, check
from scripts.import_llm_csv import (
    EXAM_SECTIONS,
    QUESTION_TYPES,
    build_blanks,
    build_note,
    classification_ids,
    group_rows,
    question_formats,
    split_list,
)

MAX_CSV_BYTES = 10 * 1024 * 1024


def _strip_folder_prefix(message: str, folder: str | Path) -> str:
    folder_path = Path(folder)
    prefixes = sorted(
        {
            f"{folder_path}/",
            f"{folder_path}\\",
            f"{folder_path.as_posix()}/",
            str(folder_path),
            folder_path.as_posix(),
        },
        key=len,
        reverse=True,
    )
    for prefix in prefixes:
        if prefix:
            message = message.replace(prefix, "")
    return message


def preview_pair(db: Session, question_data: bytes, answer_data: bytes):
    if any(not data or len(data) > MAX_CSV_BYTES for data in [question_data, answer_data]):
        raise HTTPException(400, "CSVはそれぞれ空でない10MB以内のファイルを指定してください。")
    with TemporaryDirectory(prefix="shikaku-csv-") as folder:
        paths = [Path(folder) / "問題.csv", Path(folder) / "答え.csv"]
        for path, data in zip(paths, [question_data, answer_data], strict=True):
            path.write_bytes(data)
        report = check([str(path) for path in paths])
        if report.errors:
            cleaned_errors = [_strip_folder_prefix(err, folder) for err in report.errors[:50]]
            raise HTTPException(400, "CSVの対応を確認してください。\n" + "\n".join(cleaned_errors))
        questions, answers = group_rows([(paths[0], paths[1])])
    if len(questions) > 500:
        raise HTTPException(400, "1回の読み込みは500大問以内にしてください。")
    candidates, skipped = [], []
    warnings = [_strip_folder_prefix(w, folder) for w in report.warnings]
    for key in sorted(questions):
        rows = sorted(questions[key], key=lambda row: int(row["sub_number"]))
        answer_rows = sorted(answers.get(key, []), key=lambda row: int(row["sub_number"]))
        grade, year, number = key
        title = f"{grade}級・{year}年度・問題{number}"
        lead = rows[0]
        experience = all(row["category"] == "経験記述" for row in rows)
        if experience and not answer_rows:
            target_rows = rows[1:] or rows[:1]
            answer_rows = [
                {
                    **dict.fromkeys(ANSWER_COLUMNS, ""),
                    "grade": str(grade),
                    "year": str(year),
                    "number": str(number),
                    "sub_number": row["sub_number"],
                    "app_label": f"経験{row['sub_number']}",
                    "image_file": "",
                }
                for row in target_rows
            ]
        if not answer_rows:
            skipped.append(f"{title}：解答がないため対象外です。")
            continue
        try:
            field_id, subfield_id = classification_ids(db, lead["field"], lead["subfield"])
            kind = (
                "short_answer"
                if lead["category"] == "経験記述"
                else QUESTION_TYPES[lead["category"]]
            )
            formats = question_formats(rows)
            if experience:
                formats.update({int(row["sub_number"]): "experience" for row in rows})
            blanks = build_blanks(kind, split_list(lead["word_bank"]), answer_rows, formats)
            # CSV内の図ファイル名は自動で結び付けず、今回の画像一覧から人が選ぶ。
            image_hints = [
                f"{'共通' if row['sub_number'] == '0' else '小問' + row['sub_number']}：{row['image_file']}"
                for row in rows
                if row["image_file"]
            ]
            for blank, row in zip(blanks, answer_rows, strict=True):
                blank.pop("images", None)
                if row.get("alternative_image_file"):
                    image_hints.append(
                        f"空欄{blank['label']}の別解：{row['alternative_image_file']}"
                    )
                if row["image_file"]:
                    image_hints.append(f"空欄{blank['label']}：{row['image_file']}")
            existing = db.scalar(
                select(Question).where(
                    Question.grade == grade, Question.year == year, Question.number == number
                )
            )
            values = {
                "grade": grade,
                "year": year,
                "number": number,
                "field_id": field_id,
                "subfield_id": subfield_id,
                "text": lead["text"],
                "question_type": kind,
                "classification_note": build_note(rows),
                "classification_status": (
                    existing.classification_status
                    if existing
                    else "needs_review"
                    if lead["figure"] or field_id is None
                    else "unchecked"
                ),
                "exam_section": EXAM_SECTIONS.get(lead["exam_section"]),
                "source": lead["source"][:255] or None,
                "sub_questions": [
                    {
                        "number": int(row["sub_number"]),
                        "text": row["text"],
                        **(
                            {
                                "sub_question_id": next(
                                    (
                                        sub.sub_question_id
                                        for sub in db.scalars(
                                            select(SubQuestion).where(
                                                SubQuestion.question_id == existing.question_id,
                                                SubQuestion.number == int(row["sub_number"]),
                                                SubQuestion.archived.is_(False),
                                            )
                                        )
                                    ),
                                    None,
                                )
                            }
                            if existing
                            else {}
                        ),
                    }
                    for row in rows
                    if row["sub_number"] != "0"
                ],
                "blanks": blanks,
            }
            if formats:
                values["editor_state"] = {
                    "formats": {str(key): value for key, value in formats.items()}
                }
            blank_formats = {
                blank["label"]: row["question_format"]
                for blank, row in zip(blanks, answer_rows, strict=True)
                if row.get("question_format")
            }
            if blank_formats:
                values.setdefault("editor_state", {})["blank_formats"] = blank_formats
            if existing:
                values["version"] = existing.version
            question = QuestionInput(**values)
        except (ValueError, ValidationError) as error:
            message = error.errors()[0]["msg"] if isinstance(error, ValidationError) else str(error)
            raise HTTPException(400, f"{title}：{message}") from None
        previous = public_question(db, existing, editor=True) if existing else None
        existing_explanations = (
            {blank["label"]: blank["explanation"] or "" for blank in previous["blanks"]}
            if previous
            else {}
        )
        base_images = {
            "problem": [
                {
                    "label": image["label"],
                    "image_path": image["image_path"],
                    "image_id": image["image_id"],
                    "sub_question_number": image.get("sub_question_number"),
                }
                for image in previous["images"]
            ]
            if previous
            else [],
            "answers": {
                blank["label"]: [
                    {
                        "label": image["label"],
                        "image_path": image["image_path"],
                        "image_id": image["image_id"],
                        "purpose": image.get("purpose", "explanation"),
                    }
                    for image in blank["images"]
                ]
                for blank in previous["blanks"]
            }
            if previous
            else {},
        }
        candidates.append(
            {
                "base_images": base_images,
                # 画面で編集しない出典・下線部・照合者などもCSVへ戻せるよう保持する。
                "csv_source": {
                    "questions": rows,
                    "answers": {
                        blank.label: row
                        for blank, row in zip(question.blanks, answer_rows, strict=True)
                    },
                },
                "protected_labels": list(
                    db.scalars(select(Blank.label).where(Blank.question_id == existing.question_id))
                )
                if existing
                else [],
                "key": f"{grade}-{year}-{number}",
                "question": question.model_dump(exclude_unset=True),
                "expected_id": existing.question_id if existing else None,
                "deleted": bool(existing and existing.deleted_at),
                "image_hints": image_hints,
                "explanations": {
                    blank.label: row["explanation"] or existing_explanations.get(blank.label, "")
                    for blank, row in zip(question.blanks, answer_rows, strict=True)
                },
            }
        )
    return {
        "candidates": candidates,
        "skipped": skipped,
        "warnings": warnings,
        "total": len(questions),
        "fields": [
            {"id": f.field_id, "name": f.name}
            for f in db.scalars(select(Field).order_by(Field.display_order, Field.field_id))
        ],
        "subfields": [
            {"id": s.subfield_id, "field_id": s.field_id, "name": s.name}
            for s in db.scalars(select(Subfield).order_by(Subfield.subfield_id))
        ],
    }


def register_candidate(db: Session, draft: RegisterCandidate, files: list[bytes], actor_id: int):
    question = draft.question
    existing = db.scalar(
        select(Question).where(
            Question.grade == question.grade,
            Question.year == question.year,
            Question.number == question.number,
        )
    )
    if (existing.question_id if existing else None) != draft.expected_id:
        raise HTTPException(
            409, "登録状況が変わりました。CSVを読み直して、更新対象を確認してください。"
        )
    if existing:
        if question.version is None:
            raise HTTPException(409, "更新前のバージョンがありません。CSVを読み直してください。")
        if existing.version != question.version:
            raise HTTPException(409, SAVE_CONFLICT_MESSAGE)
    if {item.file_index for item in draft.attachments} != set(range(len(files))):
        raise HTTPException(400, "選択した画像と追加先が一致しません。")
    if draft.replace_images and (
        question.images is None or any(blank.images is None for blank in question.blanks)
    ):
        raise HTTPException(400, "画像の更新では問題・各解答の画像一覧をすべて指定してください。")
    paths = []
    try:
        for data in files:
            paths.append(save_upload(data))
        values = question.model_dump(exclude_unset=True)
        if existing:
            old = public_question(db, existing)
            # 空欄は既存解説を削除せず保持する。非空欄の変更だけを下で履歴に追加する。
            # 未指定の既存図を消さず、選択分だけ追加する。
            if not draft.replace_images:
                values["images"] = [
                    {
                        "label": i["label"],
                        "image_path": i["image_path"],
                        "sub_question_number": i.get("sub_question_number"),
                    }
                    for i in old["images"]
                ]
            old_blanks = {b["label"]: b for b in old["blanks"]}
            for blank in values["blanks"]:
                previous = old_blanks.get(blank["label"])
                if previous:
                    blank["blank_id"] = previous["blank_id"]
                    if not draft.replace_images:
                        blank["images"] = [
                            {
                                "label": i["label"],
                                "image_path": i["image_path"],
                                "purpose": i.get("purpose", "explanation"),
                            }
                            for i in previous["images"]
                        ]
        for binding in sorted(
            draft.attachments, key=lambda item: item.position if item.position is not None else 400
        ):
            target = (
                values
                if binding.target_label is None
                else next(b for b in values["blanks"] if b["label"] == binding.target_label)
            )
            target.setdefault("images", []).insert(
                binding.position if binding.position is not None else len(target.get("images", [])),
                {
                    "image_path": paths[binding.file_index],
                    **(
                        {"sub_question_number": binding.sub_question_number}
                        if binding.target_label is None
                        else {"purpose": binding.purpose}
                    ),
                },
            )
        prepared = QuestionInput(**values)
        saved = save_question(
            db,
            prepared,
            existing.question_id if existing and not existing.deleted_at else None,
            commit_changes=False,
        )
        for blank in saved["blanks"]:
            body = draft.explanations.get(blank["label"], "").strip()
            if body and body != (blank["explanation"] or "").strip():
                db.add(
                    Explanation(
                        blank_id=blank["blank_id"],
                        body=body,
                        updated_by=actor_id,
                        updated_at=datetime.now(UTC),
                    )
                )
        db.flush()
        result = public_question(db, db.get(Question, saved["question_id"]), editor=True)
        result["import_attachments"] = [
            {
                "target_label": binding.target_label,
                "image_path": paths[binding.file_index],
                "sub_question_number": binding.sub_question_number,
                "purpose": binding.purpose,
            }
            for binding in draft.attachments
        ]
        commit(db)
    except Exception:
        db.rollback()
        forget_stale(db)
        for path in paths:
            try:
                resolve_image_file(database_url.DATA_DIR, path).unlink()
            except (ValueError, OSError):
                pass
        raise
    remove_unused_files(db)
    return result
