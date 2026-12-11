"""お知らせ別のペア設定。旧受験を移さず、保存後の配信だけを分離する。"""

from fastapi import HTTPException

from app.models import MockExam
from app.schemas.mock_exam_reviewers import ReviewerAssignmentsInput
from app.services.announcements import AnnouncementStore
from app.services.database import check_version, commit, flush, utc
from app.services.mock_exam_reviewers import list_assignments, save_assignments
from app.services.notice_mock_deliveries import create_delivery, delivery_exam


def scope(db, notice_id, source_id, admin):
    store = AnnouncementStore(db)
    notice = store.get(notice_id, admin, admin=True)
    source = db.get(MockExam, source_id)
    if (
        source is None
        or source.source_mock_exam_id is not None
        or source_id not in store.mock_exam_ids(notice)
    ):
        raise HTTPException(404, "このお知らせにリンクされた模擬試験ではありません。")
    return notice, source, delivery_exam(db, notice_id, source_id)


def list_notice_assignments(db, notice_id, source_id, admin):
    notice, source, delivered = scope(db, notice_id, source_id, admin)
    data = list_assignments(db, delivered.mock_exam_id if delivered else source.mock_exam_id)
    if delivered is None:
        eligible = {
            u["user_id"] for u in data["candidates"] if u["role"] == "learner" and u["is_studying"]
        }
        data["examinees"] = [u for u in data["examinees"] if u["user_id"] in eligible]
    return {
        **data,
        "announcement_id": notice_id,
        "source_mock_exam_id": source_id,
        "notice_version": notice.version,
        "notice_title": notice.title,
        "is_notice_scoped": delivered is not None,
    }


def save_notice_assignments(db, notice_id, source_id, admin, payload):
    notice, source, delivered = scope(db, notice_id, source_id, admin)
    if notice.deleted_at is not None:
        raise HTTPException(400, "お知らせを復元してからペアを変更してください。")
    before = list_notice_assignments(db, notice_id, source_id, admin)
    if utc(payload.expected_updated_at) != utc(
        delivered.updated_at if delivered else source.updated_at
    ):
        raise HTTPException(409, "模擬試験の設定が更新されました。一覧を読み直してください。")
    eligible = {u["user_id"] for u in before["examinees"]}
    if any(a.examinee_user_id not in eligible for a in payload.assignments):
        raise HTTPException(400, "この配信の対象外の受験者が含まれています。")
    check_version(notice, payload.notice_version)
    flush(db)
    delivered = delivered or create_delivery(db, notice, source)
    settings = ReviewerAssignmentsInput(**payload.model_dump(exclude={"notice_version"}))
    save_assignments(db, delivered.mock_exam_id, settings, admin.id, commit_result=False)
    commit(db)
    return list_notice_assignments(db, notice_id, source_id, admin)


def list_notice_question_assignments(db, notice_id, admin):
    from sqlalchemy import select

    from app.models import AnnouncementReviewer
    from app.schemas.announcements import AnnouncementQuestionSelection
    from app.services.announcement_reviewers import reviewer_options

    store = AnnouncementStore(db)
    notice = store.get(notice_id, admin, admin=True)
    q_ids = store.question_ids(notice.announcement_id)
    selections = [
        AnnouncementQuestionSelection(**s)
        for s in store.question_selections(notice.announcement_id)
    ]
    options = reviewer_options(
        db,
        type(
            "Opts",
            (),
            {
                "question_ids": q_ids,
                "mock_exam_ids": [],
                "question_selections": selections,
                "target_audience": notice.target_audience,
            },
        )(),
    )
    if not options["available"]:
        raise HTTPException(400, "このお知らせには短文記述問題が含まれていません。")

    current_pairs = {
        row.examinee_user_id: row.reviewer_user_id
        for row in db.scalars(
            select(AnnouncementReviewer).where(AnnouncementReviewer.announcement_id == notice_id)
        )
    }
    candidate_map = {u["user_id"]: u for u in options["candidates"]}
    default_reviewer = next((u for u in options["candidates"] if u["role"] == "admin"), None)
    examinees = []
    for examinee in options["examinees"]:
        rev_id = current_pairs.get(examinee["user_id"])
        rev = candidate_map.get(rev_id) if rev_id else None
        examinees.append(
            {
                **examinee,
                "reviewer": rev,
                "answer_count": 0,
                "pending_count": 0,
            }
        )

    return {
        "mock_exam_id": 0,
        "title": "短文記述問題",
        "announcement_id": notice_id,
        "notice_version": notice.version,
        "notice_title": notice.title,
        "is_published": notice.published_at is not None and notice.deleted_at is None,
        "grading_mode": "peer",
        "updated_at": utc(notice.created_at),
        "default_reviewer": default_reviewer,
        "candidates": options["candidates"],
        "examinees": examinees,
        "is_notice_scoped": True,
    }


def save_notice_question_assignments(db, notice_id, admin, payload):
    from app.schemas.announcements import AnnouncementInput, AnnouncementQuestionSelection
    from app.schemas.mock_exam_reviewers import ReviewerAssignment
    from app.services.announcement_reviewers import apply_settings

    store = AnnouncementStore(db)
    notice = store.get(notice_id, admin, admin=True)
    if notice.deleted_at is not None:
        raise HTTPException(400, "お知らせを復元してからペアを変更してください。")
    check_version(notice, payload.notice_version)

    assignments = (
        [ReviewerAssignment(**a.model_dump()) for a in payload.assignments]
        if payload.grading_mode == "peer"
        else []
    )
    q_ids = store.question_ids(notice.announcement_id)
    selections = [
        AnnouncementQuestionSelection(**s)
        for s in store.question_selections(notice.announcement_id)
    ]
    first_ids = store.first_exam_question_ids(notice.announcement_id)

    draft = AnnouncementInput(
        title=notice.title,
        content=notice.content,
        target_audience=notice.target_audience,
        question_ids=q_ids,
        question_selections=selections,
        mock_exam_ids=[],
        first_exam_question_ids=first_ids,
        reviewer_assignments=assignments,
    )
    apply_settings(db, notice, draft, admin.id)
    notice.version += 1
    commit(db)
    return list_notice_question_assignments(db, notice_id, admin)
