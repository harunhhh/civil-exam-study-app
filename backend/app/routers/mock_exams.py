from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy.orm import Session

from app.core.request_origin import require_trusted_origin
from app.db.session import get_db
from app.models import MockExam, User
from app.schemas.auth import CurrentUser
from app.schemas.mock_exams import MockExamInput, PublicationInput
from app.schemas.mock_question_feedback import QuestionFeedbackBatch
from app.services.auth import require_admin
from app.services.first_exam_mock_sources import source_listing
from app.services.mock_exam_results import exam_results, home_participation, learner_results
from app.services.mock_exams import MockExamStore, validate_configuration
from app.services.mock_question_feedback import send_question_feedback

router = APIRouter(
    prefix="/api/admin/mock-exams", tags=["mock-exams"], dependencies=[Depends(require_admin)]
)


def get_store(db: Session = Depends(get_db)):
    return MockExamStore(db)


@router.post(
    "/{exam_id}/results/{learner_id}/feedback", dependencies=[Depends(require_trusted_origin)]
)
def question_feedback(
    exam_id: Annotated[int, Path(gt=0)],
    learner_id: Annotated[int, Path(gt=0)],
    payload: QuestionFeedbackBatch,
    user: CurrentUser = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return send_question_feedback(db, db.get(User, user.id), exam_id, learner_id, payload)


@router.get("/first-question-sources")
def first_sources(
    page: int = Query(1, ge=1, le=100000),
    grade: int | None = Query(None, ge=1, le=2),
    year: int | None = Query(None, ge=1900, le=2200),
    field_id: int | None = Query(None, ge=1),
    has_explanation: bool | None = None,
    q: str | None = Query(None, max_length=100),
    ids: Annotated[list[int] | None, Query(max_length=100)] = None,
    period: str | None = Query(None, max_length=10),
    subfield_id: int | None = Query(None, ge=1),
    # 大分類なし・小分類なしの問題だけを読む
    no_field: bool = False,
    no_subfield: bool = False,
    db: Session = Depends(get_db),
):
    # 問題を選ぶ画面は、条件を指定してからその条件の問題だけを読む。
    # period は DB の区分の値（1級は A・B、2級は 前期・後期）
    return source_listing(
        db,
        page,
        grade,
        year,
        field_id,
        has_explanation,
        (q or "").strip() or None,
        ids,
        period or None,
        subfield_id=subfield_id,
        no_field=no_field,
        no_subfield=no_subfield,
    )


@router.get("/participation")
def participation(db: Session = Depends(get_db)):
    return home_participation(db)


@router.get("/{exam_id}/results")
def results(
    exam_id: Annotated[int, Path(gt=0)],
    page: int = Query(1, ge=1, le=100000),
    db: Session = Depends(get_db),
):
    return exam_results(db, exam_id, page)


@router.get("/{exam_id}/results/{user_id}")
def user_results(
    exam_id: Annotated[int, Path(gt=0)],
    user_id: Annotated[int, Path(gt=0)],
    db: Session = Depends(get_db),
):
    return learner_results(db, exam_id, user_id)


@router.get("")
def listing(
    page: int = Query(1, ge=1, le=100000),
    published: bool | None = Query(None),
    store=Depends(get_store),
):
    return store.listing(page, published)


@router.post("", status_code=201, dependencies=[Depends(require_trusted_origin)])
def create(
    payload: MockExamInput, store=Depends(get_store), admin: CurrentUser = Depends(require_admin)
):
    if payload.sections is not None and payload.reviewer_user_id is None:
        payload.reviewer_user_id = admin.id
    return store.save(payload)


@router.put("/{exam_id}", dependencies=[Depends(require_trusted_origin)])
def edit(
    exam_id: Annotated[int, Path(gt=0, le=2**63 - 1)],
    payload: MockExamInput,
    store=Depends(get_store),
    admin: CurrentUser = Depends(require_admin),
):
    if payload.sections is not None and payload.reviewer_user_id is None:
        payload.reviewer_user_id = admin.id
    return store.save(payload, exam_id)


@router.patch("/{exam_id}/publication", dependencies=[Depends(require_trusted_origin)])
def publication(
    exam_id: Annotated[int, Path(gt=0)],
    payload: PublicationInput,
    admin: CurrentUser = Depends(require_admin),
    store=Depends(get_store),
):
    current = store.db.get(MockExam, exam_id)
    if current is None:
        raise HTTPException(404, "模擬試験が見つかりません。")
    data = store.public(current)
    value = validate_configuration(
        title=data["title"],
        grade=data["grade"],
        exam_stage=data["exam_stage"],
        grading_mode=data["grading_mode"],
        time_limit_minutes=data["time_limit_minutes"],
        sections=data["sections"],
        reviewer_user_id=admin.id,
        is_published=payload.is_published,
        expected_updated_at=payload.expected_updated_at,
    )
    return store.save(value, exam_id)
