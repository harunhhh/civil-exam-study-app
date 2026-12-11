from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.image_paths import resolve_image_file
from app.core.request_origin import require_trusted_origin
from app.db import database_url
from app.db.session import get_db
from app.models import FirstExamQuestion, Question, QuestionRevision
from app.schemas.auth import CurrentUser
from app.schemas.import_workspace import CsvExportRequest, RegisterCandidate
from app.services.auth import require_admin
from app.services.csv_export import export_pair
from app.services.database import MAX_PAGE, paginate, utc
from app.services.import_workspace import MAX_CSV_BYTES, preview_pair, register_candidate
from app.services.pdf_image_gallery import MAX_PDF_BYTES, extract_gallery
from app.services.questions import public_questions, question_listing, target_question

router = APIRouter(
    prefix="/api/admin/import-workspace",
    tags=["import-workspace"],
    dependencies=[Depends(require_admin)],
)


@router.get("/image")
def workspace_image(path: str = Query(max_length=255)):
    try:
        image = resolve_image_file(database_url.DATA_DIR, path)
    except (ValueError, OSError):
        raise HTTPException(404, "画像が見つかりません。") from None
    return FileResponse(image, headers={"Cache-Control": "private, no-store"})


@router.get("/records")
def workspace_records(
    deleted: bool = False,
    page: int = Query(1, ge=1, le=MAX_PAGE),
    per_page: int = Query(50, ge=1, le=100),
    grade: int | None = Query(None, ge=1, le=2),
    year: int | None = Query(None, ge=1900, le=2200),
    field_id: int | None = Query(None, ge=1),
    subfield_id: int | None = Query(None, ge=1),
    # 大分類なし・小分類なしの問題だけを読む
    no_field: bool = False,
    no_subfield: bool = False,
    has_explanation: bool | None = None,
    q: str | None = Query(None, max_length=100),
    question_type: Annotated[list[str] | None, Query(max_length=5)] = None,
    ids: Annotated[list[int] | None, Query(max_length=100)] = None,
    db: Session = Depends(get_db),
):
    # 問題を選ぶ画面は、条件を指定してからその条件の問題だけを読む
    return paginate(
        db,
        question_listing(
            grade,
            year,
            field_id,
            has_explanation,
            deleted,
            subfield_id=subfield_id,
            keyword=(q or "").strip() or None,
            question_types=question_type,
            ids=ids,
            no_field=no_field,
            no_subfield=no_subfield,
        ),
        page,
        per_page,
        serialize_many=lambda questions: public_questions(db, questions, editor=True),
    )


@router.get("/record-years")
def workspace_record_years(db: Session = Depends(get_db)):
    """問題を選ぶ画面の年度の選択肢（試験区分・級ごとの登録済みの年度）。"""
    result = {"first": {"1": [], "2": []}, "second": {"1": [], "2": []}}
    for stage, model in (("first", FirstExamQuestion), ("second", Question)):
        statement = select(model.grade, model.year).distinct()
        statement = statement.where(model.deleted_at.is_(None))
        for grade, year in db.execute(statement.order_by(model.year.desc())):
            result[stage][str(grade)].append(year)
    return result


@router.get("/history/{question_id}")
def workspace_history(question_id: int, db: Session = Depends(get_db)):
    question = target_question(db, question_id, True)
    return [
        {
            "id": item.revision_id,
            "operation": item.operation,
            "created_at": utc(item.created_at),
            "snapshot": {
                **item.snapshot,
                "created_at": utc(question.created_at) if question.created_at else None,
            },
        }
        for item in db.scalars(
            select(QuestionRevision)
            .where(QuestionRevision.question_id == question_id)
            .order_by(QuestionRevision.revision_id.desc())
            .limit(50)
        )
    ]


@router.post("/csv-export", dependencies=[Depends(require_trusted_origin)])
async def csv_export(request: Request, response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > 20 * 1024 * 1024:
            raise HTTPException(413, "CSV出力は20MB以内にしてください。")
    try:
        draft = CsvExportRequest.model_validate_json(body)
    except ValidationError:
        raise HTTPException(
            400, "出力する問題・小問・解答・画像の内容を確認してください。"
        ) from None
    return await run_in_threadpool(export_pair, db, draft)


@router.post("/csv-preview", dependencies=[Depends(require_trusted_origin)])
async def csv_preview(
    question_file: Annotated[UploadFile, File()],
    answer_file: Annotated[UploadFile, File()],
    db: Session = Depends(get_db),
):
    try:
        if any(
            not (file.filename or "").lower().endswith(".csv")
            for file in [question_file, answer_file]
        ):
            raise HTTPException(400, "問題CSVと答えCSVをそれぞれ指定してください。")
        question = await question_file.read(MAX_CSV_BYTES + 1)
        answer = await answer_file.read(MAX_CSV_BYTES + 1)
        return await run_in_threadpool(preview_pair, db, question, answer)
    finally:
        await question_file.close()
        await answer_file.close()


@router.post("/pdf-images", dependencies=[Depends(require_trusted_origin)])
async def pdf_images(
    files: Annotated[list[UploadFile], File()],
    mode: str = Query(default="add"),
):
    try:
        if len(files) > 8:
            raise HTTPException(400, "PDFは8ファイル以内で指定してください。")
        data, total = [], 0
        for file in files:
            content = await file.read(MAX_PDF_BYTES + 1)
            total += len(content)
            if total > MAX_PDF_BYTES:
                raise HTTPException(400, "PDFは合計20MB以内で指定してください。")
            data.append((file.filename or "", content))
        return await run_in_threadpool(extract_gallery, data, mode=mode)
    finally:
        for file in files:
            await file.close()


@router.post("/register", status_code=201, dependencies=[Depends(require_trusted_origin)])
async def register(
    payload: Annotated[str, Form(max_length=2_000_000)],
    files: Annotated[list[UploadFile] | None, File()] = None,
    actor: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    files = files or []
    try:
        try:
            draft = RegisterCandidate.model_validate_json(payload)
        except ValidationError:
            raise HTTPException(
                400,
                "登録内容を確認してください。本文・空欄・採点ポイント・画像の追加先を確認してください。",
            ) from None
        if len(files) > 40:
            raise HTTPException(400, "1回に登録する画像は40枚以内にしてください。")
        data, total = [], 0
        for file in files:
            content = await file.read(10 * 1024 * 1024 + 1)
            total += len(content)
            if total > 50 * 1024 * 1024:
                raise HTTPException(400, "登録画像は合計50MB以内にしてください。")
            data.append(content)
        try:
            return await run_in_threadpool(register_candidate, db, draft, data, actor.id)
        except ValidationError:
            raise HTTPException(
                400,
                "画像の数や名前、問題文と空欄記号の対応を確認してください。登録は取り消しました。",
            ) from None
    finally:
        for file in files:
            await file.close()
