"""一次試験（4択問題）の管理者向けCRUDおよびCSVインポートルーター。"""

import csv
import io
import re
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Path, Query, UploadFile
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.models import FirstExamQuestion
from app.schemas.first_exam import (
    FirstExamCsvPreviewItem,
    FirstExamCsvPreviewResponse,
    FirstExamQuestionCreate,
    FirstExamQuestionListResponse,
    FirstExamQuestionResponse,
    FirstExamQuestionUpdate,
)
from app.services.auth import require_admin
from app.services.database import SAVE_CONFLICT_MESSAGE, commit, require_restorable, utc
from app.services.first_exam_images import (
    all_image_paths,
    image_paths_from_values,
    replace_choice_images,
    replace_explanation_images,
    replace_images,
    requested_choice_images,
    requested_explanation_images,
    requested_images,
)
from app.services.image_files import mark_stale, remove_unused_files
from app.services.images import MAX_IMAGE_BYTES, save_upload

router = APIRouter(
    prefix="/api/admin/first-exam-questions",
    tags=["first-exam-admin"],
    dependencies=[Depends(require_admin)],
)
# 書き込みは、ほかの管理 API と同じく送信元（Origin / Referer）を確かめる
write = [Depends(require_trusted_origin)]


def extract_choices_and_alts(
    correct_str: str, alt_str: str | None
) -> tuple[int | None, str | None]:
    def numbers(value: str) -> list[str] | None:
        trans = str.maketrans(
            {
                "１": "1",
                "２": "2",
                "３": "3",
                "４": "4",
                "⑴": "1",
                "⑵": "2",
                "⑶": "3",
                "⑷": "4",
                "①": "1",
                "②": "2",
                "③": "3",
                "④": "4",
            }
        )
        val = value.translate(trans).strip()
        if not val:
            return []
        if re.fullmatch(r"[1-4](?:(?:[\s,、，・/／;；&＆と]|または)+[1-4])*", val):
            return re.findall(r"[1-4]", val)
        m = re.match(
            r"^\s*(?:([⑴-⑷①-④])|\(([1-4１-４])\)|（([1-4１-４])）|([1-4１-４])[\.:：、・／/](?!\d))\s*(.*)$",
            value,
        )
        if m:
            digit = next(g for g in m.groups()[:4] if g is not None)
            return [digit.translate(trans)]
        return None

    digits = numbers(str(correct_str or ""))
    extra_alts = numbers(str(alt_str or ""))
    if not digits or extra_alts is None:
        return None, None
    main_choice = int(digits[0])
    alt_digits = list(dict.fromkeys(d for d in [*digits[1:], *extra_alts] if int(d) != main_choice))
    alt_choices = ",".join(alt_digits) if alt_digits else None
    return main_choice, alt_choices


_LEGACY_CHOICE_SPLIT_RE = re.compile(
    r"^(.*?)\n*[（\(]1[）\)]\s*(.*?)\n+[（\(]2[）\)]\s*(.*?)\n+[（\(]3[）\)]\s*(.*?)\n+[（\(]4[）\)]\s*(.*?)$",
    re.DOTALL,
)


def _infer_period(explicit_period: str, note: str = "", filename: str = "") -> str:
    p = (explicit_period or "").strip()
    if p:
        return p
    combined = f"{note} {filename}"
    if "問題A" in combined or "_A_" in combined or "_A." in combined:
        return "A"
    if "問題B" in combined or "_B_" in combined or "_B." in combined:
        return "B"
    if "前期" in combined:
        return "前期"
    if "後期" in combined:
        return "後期"
    return ""


async def _decode_csv_upload(upload: UploadFile) -> str:
    data = await upload.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(400, "CSVファイルは10MB以内にしてください。")
    for enc in ("utf-8-sig", "utf-8", "cp932", "shift_jis"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    raise HTTPException(
        400, "CSVの文字コードを判定できませんでした。UTF-8またはShift_JIS形式で保存してください。"
    )


def parse_first_exam_csv_content(
    text: str,
    db: Session,
    answer_text: str | None = None,
    question_filename: str = "",
    answer_filename: str = "",
):
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(400, "CSVヘッダーが見つかりません。")

    ans_by_no_period: dict[tuple[str, str, str], list[tuple[str, dict[str, str]]]] = {}
    if answer_text is not None:
        ans_reader = csv.DictReader(io.StringIO(answer_text))
        if not ans_reader.fieldnames:
            raise HTTPException(400, "答えCSVのヘッダーが見つかりません。")
        for a_row in ans_reader:
            a_grade = (a_row.get("grade") or "").strip()
            a_year = (a_row.get("year") or "").strip()
            a_period = _infer_period(
                a_row.get("period") or "",
                a_row.get("note") or "",
                answer_filename,
            )
            a_num = (a_row.get("number") or "").strip()
            if a_grade and a_year and a_num:
                ans_by_no_period.setdefault((a_grade, a_year, a_num), []).append((a_period, a_row))

    items: list[FirstExamCsvPreviewItem] = []
    errors: list[str] = []
    valid_count = 0
    invalid_count = 0

    for row_idx, row in enumerate(reader, start=2):
        row_errors: list[str] = []

        grade_val = (row.get("grade") or "").strip()
        year_val = (row.get("year") or "").strip()
        period_val = _infer_period(
            row.get("period") or "",
            row.get("note") or "",
            question_filename,
        )
        number_val = (row.get("number") or "").strip()
        exam_section_val = (row.get("exam_section") or "").strip()
        field_name_val = (row.get("field") or "").strip()
        subfield_name_val = (row.get("subfield") or "").strip()
        text_val = (row.get("text") or "").strip()
        c1_val = (row.get("choice_1") or "").strip()
        c2_val = (row.get("choice_2") or "").strip()
        c3_val = (row.get("choice_3") or "").strip()
        c4_val = (row.get("choice_4") or "").strip()
        correct_raw = (row.get("correct_choice") or row.get("correct_answer") or "").strip()
        alt_raw = (row.get("alt_choices") or row.get("alt_answers") or "").strip()
        explanation_val = (row.get("explanation") or "").strip()
        image_val = (row.get("image_file") or "").strip()

        if not (c1_val and c2_val and c3_val and c4_val) and text_val:
            m = _LEGACY_CHOICE_SPLIT_RE.match(text_val)
            if m:
                text_val = m.group(1).strip()
                c1_val = m.group(2).strip()
                c2_val = m.group(3).strip()
                c3_val = m.group(4).strip()
                c4_val = m.group(5).strip()

        if answer_text is not None:
            candidates = ans_by_no_period.get((grade_val, year_val, number_val), [])
            exact = [answer for period, answer in candidates if period == period_val]
            compatible = exact or [
                answer for period, answer in candidates if not period or not period_val
            ]
            matched_ans = compatible[0] if len(compatible) == 1 else None
            if len(compatible) > 1:
                row_errors.append(
                    "答えCSVの候補が複数あります。期・問題番号の重複を確認してください。"
                )
            elif candidates and not compatible:
                row_errors.append("問題CSVと答えCSVの期が一致しません。")
            if matched_ans is not None:
                ans_correct = (
                    matched_ans.get("correct_choice") or matched_ans.get("correct_answer") or ""
                ).strip()
                ans_alt = (
                    matched_ans.get("alt_choices") or matched_ans.get("alt_answers") or ""
                ).strip()
                ans_exp = (matched_ans.get("explanation") or "").strip()
                if ans_correct:
                    correct_raw = ans_correct
                if ans_alt:
                    alt_raw = ans_alt
                if ans_exp and not explanation_val:
                    explanation_val = ans_exp
            elif not correct_raw:
                row_errors.append(
                    "答えCSVに対応する問題（級・年度・期・問題番号）が見つかりません。"
                )

        grade_int = 0
        if grade_val in ("1", "2"):
            grade_int = int(grade_val)
        else:
            row_errors.append("級（grade）は1または2を指定してください。")

        year_int = 0
        if year_val.isdigit() and 2000 <= int(year_val) <= 2100:
            year_int = int(year_val)
        else:
            row_errors.append("年度（year）は2000〜2100年の数値を指定してください。")

        number_int = 0
        if number_val.isdigit() and 1 <= int(number_val) <= 200:
            number_int = int(number_val)
        else:
            row_errors.append("問題番号（number）は1〜200の数値を指定してください。")

        if not text_val and not image_val:
            row_errors.append("問題文（text）または画像ファイル（image_file）を入力してください。")
        if not c1_val or not c2_val or not c3_val or not c4_val:
            row_errors.append("選択肢1〜4（choice_1〜choice_4）をすべて入力してください。")

        main_choice, alt_choices = extract_choices_and_alts(correct_raw, alt_raw)
        if main_choice is None:
            row_errors.append(
                f"正解・別解番号は1〜4を区切って指定してください（正解: {correct_raw}、別解: {alt_raw}）。"
            )

        is_valid = len(row_errors) == 0
        if is_valid:
            valid_count += 1
        else:
            invalid_count += 1
            errors.append(f"行 {row_idx} (No.{number_val or '?'}): {', '.join(row_errors)}")

        item = FirstExamCsvPreviewItem(
            row_number=row_idx,
            grade=grade_int or 2,
            year=year_int or 2024,
            period=period_val or None,
            number=number_int or 1,
            exam_section=exam_section_val or None,
            field_name=field_name_val or None,
            subfield_name=subfield_name_val or None,
            text=text_val,
            choice_1=c1_val,
            choice_2=c2_val,
            choice_3=c3_val,
            choice_4=c4_val,
            correct_choice=main_choice or 1,
            alt_choices=alt_choices,
            explanation=explanation_val or None,
            image_file=image_val or None,
            is_valid=is_valid,
            errors=row_errors,
        )
        items.append(item)

    return FirstExamCsvPreviewResponse(
        total_rows=len(items),
        valid_rows=valid_count,
        invalid_rows=invalid_count,
        items=items,
        errors=errors[:50],
    )


@router.post("/csv-preview", response_model=FirstExamCsvPreviewResponse, dependencies=write)
async def preview_first_exam_csv(
    file: Annotated[UploadFile, File()],
    answer_file: Annotated[UploadFile | None, File()] = None,
    db: Session = Depends(get_db),
):
    text = await _decode_csv_upload(file)
    ans_text = await _decode_csv_upload(answer_file) if answer_file is not None else None
    return parse_first_exam_csv_content(
        text,
        db,
        answer_text=ans_text,
        question_filename=file.filename or "",
        answer_filename=answer_file.filename or "" if answer_file is not None else "",
    )


@router.get("", response_model=FirstExamQuestionListResponse)
def list_first_exam_questions(
    grade: Annotated[int | None, Query(ge=1, le=2)] = None,
    year: Annotated[int | None, Query(ge=2000)] = None,
    search: Annotated[str | None, Query()] = None,
    deleted: bool = False,
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int, Query(ge=1, le=200)] = 50,
    db: Session = Depends(get_db),
):
    statement = select(FirstExamQuestion).where(
        FirstExamQuestion.deleted_at.is_not(None)
        if deleted
        else FirstExamQuestion.deleted_at.is_(None)
    )
    if grade is not None:
        statement = statement.where(FirstExamQuestion.grade == grade)
    if year is not None:
        statement = statement.where(FirstExamQuestion.year == year)
    if search:
        pattern = f"%{search.strip()}%"
        statement = statement.where(
            or_(
                FirstExamQuestion.text.ilike(pattern),
                FirstExamQuestion.choice_1.ilike(pattern),
                FirstExamQuestion.choice_2.ilike(pattern),
                FirstExamQuestion.choice_3.ilike(pattern),
                FirstExamQuestion.choice_4.ilike(pattern),
                FirstExamQuestion.explanation.ilike(pattern),
            )
        )

    count_statement = select(func.count()).select_from(statement.subquery())
    total = db.scalar(count_statement) or 0

    statement = (
        statement.order_by(
            FirstExamQuestion.grade,
            FirstExamQuestion.year.desc(),
            FirstExamQuestion.period,
            FirstExamQuestion.number,
            FirstExamQuestion.id,
        )
        .offset((page - 1) * per_page)
        .limit(per_page)
    )

    items = db.scalars(statement).all()
    return FirstExamQuestionListResponse(items=list(items), total=total)


@router.post("/upload-image", dependencies=write)
async def upload_first_exam_image(
    file: Annotated[UploadFile, File()],
):
    try:
        content = await file.read(MAX_IMAGE_BYTES + 1)
        return {"image_path": save_upload(content)}
    finally:
        await file.close()


@router.get("/{question_id}", response_model=FirstExamQuestionResponse)
def get_first_exam_question(
    question_id: Annotated[int, Path(gt=0)],
    db: Session = Depends(get_db),
):
    question = db.get(FirstExamQuestion, question_id)
    if question is None:
        raise HTTPException(404, "一次試験の問題が見つかりません。")
    return question


@router.post("", response_model=FirstExamQuestionResponse, dependencies=write)
def create_first_exam_question(
    payload: FirstExamQuestionCreate,
    db: Session = Depends(get_db),
):
    paths = requested_images(payload)
    choices = requested_choice_images(payload)
    explanations = requested_explanation_images(payload)
    data = payload.model_dump(exclude={"image_files", "choice_images", "explanation_images"})
    data["image_file"] = paths[0] if paths else None
    if not data.get("period"):
        data["period"] = ""
    question = FirstExamQuestion(**data)
    db.add(question)
    try:
        replace_images(db, question, paths)
        replace_choice_images(db, question, choices)
        replace_explanation_images(db, question, explanations)
        commit(db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            400, "同じ級・年度・時期・問題番号の一次試験問題が既に登録されています。"
        )
    return question


@router.put("/{question_id}", response_model=FirstExamQuestionResponse, dependencies=write)
def update_first_exam_question(
    question_id: Annotated[int, Path(gt=0)],
    payload: FirstExamQuestionUpdate,
    db: Session = Depends(get_db),
):
    question = db.get(FirstExamQuestion, question_id)
    if question is None:
        raise HTTPException(404, "一次試験の問題が見つかりません。")

    if question.deleted_at is not None:
        raise HTTPException(409, "削除済みの一次問題です。復元してから編集してください。")
    if payload.expected_updated_at is None:
        raise HTTPException(
            409, "編集元の更新日時を確認できません。画面を読み直してから保存してください。"
        )
    old_images = all_image_paths(question)
    paths = requested_images(payload, question)
    choices = requested_choice_images(payload, question)
    explanations = requested_explanation_images(payload, question)
    data = payload.model_dump(
        exclude={"expected_updated_at", "image_files", "choice_images", "explanation_images"}
    )
    data["image_file"] = paths[0] if paths else None
    if not data.get("period"):
        data["period"] = ""
    data["updated_at"] = max(
        datetime.now(UTC), utc(question.updated_at) + timedelta(microseconds=1)
    )
    try:
        changed = db.execute(
            update(FirstExamQuestion)
            .where(
                FirstExamQuestion.id == question_id,
                FirstExamQuestion.updated_at == utc(payload.expected_updated_at),
                FirstExamQuestion.deleted_at.is_(None),
            )
            .values(**data)
            .execution_options(synchronize_session=False)
        )
        if changed.rowcount != 1:
            db.rollback()
            raise HTTPException(409, SAVE_CONFLICT_MESSAGE)
        replace_images(db, question, paths, update_legacy=False)
        replace_choice_images(db, question, choices)
        replace_explanation_images(db, question, explanations)
        mark_stale(
            db,
            set(old_images)
            - set(image_paths_from_values(paths))
            - {path for values in choices.values() for path in values}
            - set(explanations),
        )
        commit(db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            400, "同じ級・年度・時期・問題番号の一次試験問題が既に登録されています。"
        )
    remove_unused_files(db)
    return question


@router.delete("/{question_id}", dependencies=write)
def delete_first_exam_question(
    question_id: Annotated[int, Path(gt=0)],
    db: Session = Depends(get_db),
):
    question = db.get(FirstExamQuestion, question_id)
    if question is None:
        raise HTTPException(404, "一次試験の問題が見つかりません。")
    if question.deleted_at is not None:
        raise HTTPException(404, "一次試験の問題が見つかりません。")
    question.deleted_at = datetime.now(UTC)
    commit(db)
    return {"ok": True, "deleted_id": question_id}


@router.post("/{question_id}/restore", response_model=FirstExamQuestionResponse, dependencies=write)
def restore_first_exam_question(
    question_id: Annotated[int, Path(gt=0)],
    db: Session = Depends(get_db),
):
    question = db.get(FirstExamQuestion, question_id)
    if question is None:
        raise HTTPException(404, "一次試験の問題が見つかりません。")
    require_restorable(question.deleted_at)
    question.deleted_at = None
    commit(db)
    return question
