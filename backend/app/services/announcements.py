"""F26。既存モデルだけを使用し、管理者には文章のみのお知らせの確認人数を返す。"""

from datetime import UTC, datetime, timedelta
from random import SystemRandom
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import and_, delete, false, func, not_, or_, select, true
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from app.models import (
    Announcement,
    AnnouncementCheck,
    AnnouncementFirstExamQuestion,
    AnnouncementMockExam,
    AnnouncementQuestion,
    AnnouncementRecipient,
    FirstExamQuestion,
    LearningSession,
    MockExam,
    Question,
    User,
)
from app.schemas.announcements import AnnouncementInput
from app.schemas.auth import CurrentUser
from app.services.announcement_delivery import display_status, publish_due
from app.services.database import check_version, commit, flush, utc

# 管理画面では、表示終了から1日たったお知らせを「表示終了」の一覧へ分ける
ENDED_AFTER = timedelta(days=1)


def visible_to(
    record: Announcement,
    user: CurrentUser,
    now: datetime,
    *,
    is_studying: bool | None = None,
    is_recipient: bool | None = None,
) -> bool:
    studying = getattr(user, "is_studying", True) if is_studying is None else is_studying
    # 学習を集計する「学習者のみ」のお知らせは、配信時の対象者だけに見せる（集計とそろえる）。
    # is_recipient を渡さない呼び出し（模擬試験の配信など）は今までどおり学習状況で決める。
    if (
        is_recipient is not None
        and getattr(record, "learning_tracking_enabled", False)
        and record.target_audience == "learners"
    ):
        studying = is_recipient
    return (
        getattr(record, "deleted_at", None) is None
        and (getattr(record, "starts_at", None) is None or utc(record.starts_at) <= now)
        and (record.target_audience == "all" or (user.role == "learner" and studying))
        and (record.expires_at is None or utc(record.expires_at) > now)
    )


def learner_audience_condition(user_id: int, is_learner: bool, is_studying: bool):
    """学習者の一覧・未読件数で、見せてよいお知らせの条件（visible_to と同じ考え方）。"""
    if not is_learner:
        return Announcement.target_audience == "all"
    received = select(AnnouncementRecipient.announcement_id).where(
        AnnouncementRecipient.user_id == user_id
    )
    tracked = Announcement.learning_tracking_enabled.is_(True)
    return or_(
        Announcement.target_audience == "all",
        and_(
            Announcement.target_audience == "learners",
            or_(
                and_(tracked, Announcement.announcement_id.in_(received)),
                and_(not_(tracked), true() if is_studying else false()),
            ),
        ),
    )


def completed_linked_questions(
    session,
    notice,
    question_ids: list[int],
    user_id: int,
    first_exam_question_ids: list[int] | None = None,
) -> bool:
    if session is None or session.user_id != user_id:
        return False
    state = session.state
    questions = state.get("questions", [])
    target_ids = set(first_exam_question_ids if first_exam_question_ids else question_ids)
    if not target_ids:
        return False
    required = sum(len(question.get("blanks", [])) for question in questions)
    expected_exam_type = "first" if first_exam_question_ids else "second"
    return bool(
        state.get("completed") is True
        and {q.get("question_id") for q in questions} == target_ids
        and all(
            (q.get("exam_type") in (None, "second"))
            if expected_exam_type == "second"
            else (q.get("exam_type") == "first")
            for q in questions
        )
        and required > 0
        and state.get("score", {}).get("answered", 0) >= required
        and utc(session.updated_at) >= utc(notice.created_at)
    )


class AnnouncementStore:
    def __init__(self, db: Session):
        self.db = db
        # 一覧のときだけ、ページのお知らせの関連をまとめて読んで持つ（preload を参照）
        self._pre = None

    def _preloaded(self, notice_id):
        return self._pre if self._pre is not None and notice_id in self._pre["ids"] else None

    def preload(self, items, user, *, admin=False):
        """一覧で使う関連（リンク・模擬試験・問題・確認・採点者）を、ページの分まとめて読む。

        1 件ずつ読むと、お知らせ 1 件あたり約 8 本の SQL が出ていた。
        public() の中身は変えず、ここで読んだものを各メソッドが使う。
        """
        notice_ids = [item.announcement_id for item in items]
        pre = {
            "ids": set(notice_ids),
            "questions": {},
            "selections": {},
            "first": {},
            "mock_ids": {},
            "mocks": {},
            "deliveries": {},
            "second_rows": {},
            "first_rows": {},
            "checked": set(),
            "reviewers": {},
        }
        if notice_ids:
            for link in self.db.scalars(
                select(AnnouncementQuestion)
                .where(AnnouncementQuestion.announcement_id.in_(notice_ids))
                .order_by(
                    AnnouncementQuestion.announcement_id,
                    AnnouncementQuestion.order_num,
                    AnnouncementQuestion.question_id,
                )
            ):
                pre["questions"].setdefault(link.announcement_id, []).append(link.question_id)
                if link.sub_question_ids is not None:
                    pre["selections"].setdefault(link.announcement_id, []).append(
                        {"question_id": link.question_id, "sub_question_ids": link.sub_question_ids}
                    )
            for link in self.db.scalars(
                select(AnnouncementFirstExamQuestion)
                .where(AnnouncementFirstExamQuestion.announcement_id.in_(notice_ids))
                .order_by(
                    AnnouncementFirstExamQuestion.announcement_id,
                    AnnouncementFirstExamQuestion.order_num,
                    AnnouncementFirstExamQuestion.first_exam_question_id,
                )
            ):
                pre["first"].setdefault(link.announcement_id, []).append(
                    link.first_exam_question_id
                )
            for link in self.db.scalars(
                select(AnnouncementMockExam)
                .where(AnnouncementMockExam.announcement_id.in_(notice_ids))
                .order_by(AnnouncementMockExam.announcement_id, AnnouncementMockExam.order_num)
            ):
                pre["mock_ids"].setdefault(link.announcement_id, []).append(link.mock_exam_id)
            mock_ids = {i for ids in pre["mock_ids"].values() for i in ids} | {
                item.mock_exam_id for item in items if item.mock_exam_id
            }
            if mock_ids:
                pre["mocks"] = {
                    exam.mock_exam_id: exam
                    for exam in self.db.scalars(
                        select(MockExam).where(MockExam.mock_exam_id.in_(mock_ids))
                    )
                }
            for exam in self.db.scalars(
                select(MockExam)
                .where(
                    MockExam.announcement_id.in_(notice_ids),
                    MockExam.source_mock_exam_id.is_not(None),
                )
                .order_by(MockExam.mock_exam_id)
            ):
                pre["deliveries"].setdefault(exam.announcement_id, []).append(exam)
            second_ids = {i for ids in pre["questions"].values() for i in ids}
            if second_ids:
                pre["second_rows"] = {
                    row.question_id: row
                    for row in self.db.scalars(
                        select(Question).where(
                            Question.question_id.in_(second_ids), Question.deleted_at.is_(None)
                        )
                    )
                }
            first_ids = {i for ids in pre["first"].values() for i in ids}
            if first_ids:
                pre["first_rows"] = {
                    row.id: row
                    for row in self.db.scalars(
                        select(FirstExamQuestion).where(
                            FirstExamQuestion.id.in_(first_ids),
                            FirstExamQuestion.deleted_at.is_(None),
                        )
                    )
                }
            if not admin:
                pre["checked"] = set(
                    self.db.scalars(
                        select(AnnouncementCheck.announcement_id).where(
                            AnnouncementCheck.user_id == user.id,
                            AnnouncementCheck.announcement_id.in_(notice_ids),
                        )
                    )
                )
            if admin and pre["questions"]:
                from app.models import AnnouncementReviewer

                for row in self.db.scalars(
                    select(AnnouncementReviewer)
                    .where(AnnouncementReviewer.announcement_id.in_(list(pre["questions"])))
                    .order_by(
                        AnnouncementReviewer.announcement_id, AnnouncementReviewer.examinee_user_id
                    )
                ):
                    pre["reviewers"].setdefault(row.announcement_id, []).append(
                        {
                            "examinee_user_id": row.examinee_user_id,
                            "reviewer_user_id": row.reviewer_user_id,
                        }
                    )
        self._pre = pre

    def get(self, notice_id: int, user: CurrentUser, *, admin=False):
        if not admin:
            publish_due(self.db, notice_id=notice_id)
        item = self.db.get(Announcement, notice_id)
        u = self.db.get(User, user.id) if not admin else None
        u_studying = getattr(u, "is_studying", None) if u is not None else None
        is_studying = u_studying if u_studying is not None else getattr(user, "is_studying", True)
        is_recipient = (
            None
            if admin
            else self.db.scalar(
                select(AnnouncementRecipient.recipient_id).where(
                    AnnouncementRecipient.announcement_id == notice_id,
                    AnnouncementRecipient.user_id == user.id,
                )
            )
            is not None
        )
        if item is None or (
            not admin
            and not visible_to(
                item,
                user,
                datetime.now(UTC),
                is_studying=is_studying,
                is_recipient=is_recipient,
            )
        ):
            raise HTTPException(404, "お知らせが見つかりません。")
        return item

    def question_ids(self, notice_id: int):
        if pre := self._preloaded(notice_id):
            return list(pre["questions"].get(notice_id, []))
        return list(
            self.db.scalars(
                select(AnnouncementQuestion.question_id)
                .where(AnnouncementQuestion.announcement_id == notice_id)
                .order_by(AnnouncementQuestion.order_num, AnnouncementQuestion.question_id)
            )
        )

    def first_exam_question_ids(self, notice_id: int):
        if pre := self._preloaded(notice_id):
            return list(pre["first"].get(notice_id, []))
        return list(
            self.db.scalars(
                select(AnnouncementFirstExamQuestion.first_exam_question_id)
                .where(AnnouncementFirstExamQuestion.announcement_id == notice_id)
                .order_by(
                    AnnouncementFirstExamQuestion.order_num,
                    AnnouncementFirstExamQuestion.first_exam_question_id,
                )
            )
        )

    def mock_exam_ids(self, item):
        if pre := self._preloaded(item.announcement_id):
            ids = list(pre["mock_ids"].get(item.announcement_id, []))
            return ids or ([item.mock_exam_id] if item.mock_exam_id else [])
        ids = list(
            self.db.scalars(
                select(AnnouncementMockExam.mock_exam_id)
                .where(AnnouncementMockExam.announcement_id == item.announcement_id)
                .order_by(AnnouncementMockExam.order_num)
            )
        )
        return ids or ([item.mock_exam_id] if item.mock_exam_id else [])

    def question_selections(self, notice_id):
        if pre := self._preloaded(notice_id):
            return [dict(selection) for selection in pre["selections"].get(notice_id, [])]
        return [
            {"question_id": link.question_id, "sub_question_ids": link.sub_question_ids}
            for link in self.db.scalars(
                select(AnnouncementQuestion)
                .where(AnnouncementQuestion.announcement_id == notice_id)
                .order_by(AnnouncementQuestion.order_num)
            )
            if link.sub_question_ids is not None
        ]

    def delivery_key(self, notice_id):
        return {
            "announcement_id": notice_id,
            "question_ids": self.question_ids(notice_id),
            "first_exam_question_ids": self.first_exam_question_ids(notice_id),
            "question_selections": self.question_selections(notice_id),
        }

    def public(self, item, user, *, admin=False):
        pre = self._preloaded(item.announcement_id)
        ids = self.mock_exam_ids(item)
        if pre:
            mocks = [pre["mocks"].get(exam_id) for exam_id in ids]
            deliveries = {
                exam.source_mock_exam_id: exam
                for exam in pre["deliveries"].get(item.announcement_id, [])
                if exam.source_mock_exam_id in ids
            }
        else:
            mocks = [self.db.get(MockExam, exam_id) for exam_id in ids]
            deliveries = {
                exam.source_mock_exam_id: exam
                for exam in self.db.scalars(
                    select(MockExam).where(
                        MockExam.announcement_id == item.announcement_id,
                        MockExam.source_mock_exam_id.in_(ids),
                    )
                )
            }
        if not admin:
            mocks = [
                exam
                for exam in mocks
                if exam is not None
                and exam.is_published
                and (
                    exam.mock_exam_id not in deliveries
                    or deliveries[exam.mock_exam_id].is_published
                )
            ]
            ids = [exam.mock_exam_id for exam in mocks]
        mock_exam = mocks[0] if mocks else None
        question_ids = self.question_ids(item.announcement_id)
        first_ids = self.first_exam_question_ids(item.announcement_id)
        model = FirstExamQuestion if first_ids else Question
        selected = first_ids or question_ids
        key = FirstExamQuestion.id if first_ids else Question.question_id
        if pre:
            # 削除されていない問題だけ。同じ ID を 2 回数えないよう重複を除く（IN と同じ）
            pool = pre["first_rows"] if first_ids else pre["second_rows"]
            questions = [pool[qid] for qid in dict.fromkeys(selected) if qid in pool]
        else:
            questions = (
                list(
                    self.db.scalars(
                        select(model).where(key.in_(selected), model.deleted_at.is_(None))
                    )
                )
                if selected
                else []
            )
        # 解けないときは、学習者に見せる理由も返す（ボタンが黙って消えないように）
        reason = None
        if first_ids and question_ids:
            reason = "1次と2次の問題が混ざっています"
        elif len(questions) != len(selected):
            reason = "リンクした問題の一部が削除されています"
        elif len({q.grade for q in questions}) > 1:
            reason = "1級と2級の問題が混ざっています"
        elif not first_ids and not all(
            q.question_type in {"fill_in", "short_answer"} for q in questions
        ):
            reason = "この画面で解けない形式の問題が含まれています"
        if selected and reason is None:
            from app.services.announcement_selections import selected_subquestions

            try:
                for selection in self.question_selections(item.announcement_id):
                    selected_subquestions(
                        self.db, selection["question_id"], selection["sub_question_ids"]
                    )
            except HTTPException:
                reason = "指定した小問が見つかりません"
        available = bool(selected) and reason is None
        result = {
            "announcement_id": item.announcement_id,
            "title": item.title,
            "content": item.content,
            "target_audience": item.target_audience,
            "created_at": utc(item.created_at),
            "expires_at": utc(item.expires_at) if item.expires_at else None,
            "starts_at": utc(item.starts_at) if item.starts_at else None,
            "deleted_at": utc(item.deleted_at) if item.deleted_at else None,
            "published_at": utc(item.published_at) if item.published_at else None,
            "version": item.version,
            "status": display_status(item, datetime.now(UTC)),
            "question_ids": question_ids,
            "first_exam_question_ids": first_ids,
            "practice_available": available,
            "practice_unavailable_reason": reason if selected else None,
            "question_selections": self.question_selections(item.announcement_id),
            "mock_exam_id": item.mock_exam_id if admin else (ids[0] if ids else None),
            "mock_exam_ids": ids,
            "mock_exams": [
                {
                    "mock_exam_id": exam.mock_exam_id,
                    "title": exam.title,
                    "delivery_exam_id": deliveries[exam.mock_exam_id].mock_exam_id
                    if exam.mock_exam_id in deliveries
                    else None,
                }
                for exam in mocks
                if exam is not None
            ],
            "mock_exam_title": mock_exam.title if mock_exam else None,
        }
        if admin and not (question_ids or first_ids or ids or item.mock_exam_id):
            # 本文だけの配信には対象者スナップショットがないため、現在の表示対象で集計する。
            audience = [User.role == "learner", User.deleted_at.is_(None)]
            if item.target_audience == "learners":
                audience.append(User.is_studying.is_(True))
            target_count, checked_count = self.db.execute(
                select(func.count(User.user_id), func.count(AnnouncementCheck.user_id))
                .select_from(User)
                .outerjoin(
                    AnnouncementCheck,
                    and_(
                        AnnouncementCheck.user_id == User.user_id,
                        AnnouncementCheck.announcement_id == item.announcement_id,
                        AnnouncementCheck.check_method == "manual",
                    ),
                )
                .where(*audience)
            ).one()
            result["confirmation_counts"] = {
                "target_count": target_count,
                "checked_count": checked_count,
            }
        if admin:
            from app.schemas.announcements import AnnouncementQuestionSelection
            from app.services.announcement_reviewers import free_response_available, public_settings

            result["pairing_available"] = free_response_available(
                self.db,
                question_ids,
                [
                    AnnouncementQuestionSelection(**selection)
                    for selection in result["question_selections"]
                ],
                ids,
            )
            if not question_ids:
                result["reviewer_assignments"] = None
            elif pre:
                result["reviewer_assignments"] = [
                    dict(row) for row in pre["reviewers"].get(item.announcement_id, [])
                ]
            else:
                result["reviewer_assignments"] = public_settings(self.db, item.announcement_id)
        if not admin:
            result["checked"] = (
                item.announcement_id in pre["checked"]
                if pre
                else self.db.get(AnnouncementCheck, (item.announcement_id, user.id)) is not None
            )
        return result

    def listing(
        self,
        user,
        *,
        admin=False,
        page=1,
        deleted=False,
        linked_only=False,
        linked_status="all",
        ended=None,
    ):
        now = datetime.now(UTC)
        publish_due(self.db, now)
        stmt = select(Announcement).where(
            Announcement.deleted_at.is_not(None)
            if admin and deleted
            else Announcement.deleted_at.is_(None)
        )
        if admin and linked_only:
            has_questions = (
                select(AnnouncementQuestion.announcement_id)
                .where(AnnouncementQuestion.announcement_id == Announcement.announcement_id)
                .exists()
            ) | (
                select(AnnouncementFirstExamQuestion.announcement_id)
                .where(
                    AnnouncementFirstExamQuestion.announcement_id == Announcement.announcement_id
                )
                .exists()
            )
            stmt = stmt.where(
                Announcement.published_at.is_not(None),
                (Announcement.starts_at.is_(None)) | (Announcement.starts_at <= now),
                has_questions,
            )
        if admin and linked_only and linked_status == "published":
            stmt = stmt.where((Announcement.expires_at.is_(None)) | (Announcement.expires_at > now))
        if admin and linked_only and linked_status == "expired":
            stmt = stmt.where(Announcement.expires_at <= now)
        # ended を指定しないときは、今までどおり両方を返す
        if admin and not deleted and ended is not None:
            ended_at = now - ENDED_AFTER
            stmt = stmt.where(
                Announcement.expires_at <= ended_at
                if ended
                else (Announcement.expires_at.is_(None)) | (Announcement.expires_at > ended_at)
            )
        is_studying = getattr(user, "is_studying", True)
        if not admin:
            stmt = stmt.where(
                (Announcement.expires_at.is_(None)) | (Announcement.expires_at > now),
                (Announcement.starts_at.is_(None)) | (Announcement.starts_at <= now),
            )
            u = self.db.get(User, user.id)
            if u is not None and getattr(u, "is_studying", None) is not None:
                is_studying = u.is_studying
            stmt = stmt.where(
                learner_audience_condition(user.id, user.role == "learner", is_studying)
            )
        rows = self.db.scalars(
            stmt.order_by(
                Announcement.deleted_at.desc()
                if admin and deleted
                else Announcement.created_at.desc(),
                Announcement.announcement_id.desc(),
            )
            .offset((page - 1) * 20)
            .limit(21)
        ).all()
        unread_count = 0
        if not admin and user.role == "learner":
            active_notice_ids = select(Announcement.announcement_id).where(
                Announcement.deleted_at.is_(None),
                (Announcement.expires_at.is_(None)) | (Announcement.expires_at > now),
                (Announcement.starts_at.is_(None)) | (Announcement.starts_at <= now),
            )
            active_notice_ids = active_notice_ids.where(
                learner_audience_condition(user.id, True, is_studying)
            )

            checked_notice_ids = select(AnnouncementCheck.announcement_id).where(
                AnnouncementCheck.user_id == user.id
            )
            unread_stmt = (
                select(func.count())
                .select_from(Announcement)
                .where(
                    Announcement.announcement_id.in_(active_notice_ids),
                    Announcement.announcement_id.not_in(checked_notice_ids),
                )
            )
            unread_count = self.db.scalar(unread_stmt) or 0

        self.preload(rows[:20], user, admin=admin)
        try:
            items = [self.public(row, user, admin=admin) for row in rows[:20]]
        finally:
            self._pre = None
        return {
            "items": items,
            "page": page,
            "has_more": len(rows) > 20,
            "unread_count": unread_count,
        }

    def validate_links(self, payload: AnnouncementInput, *, allow_expired=False):
        now = datetime.now(UTC)
        if not allow_expired and payload.expires_at and payload.expires_at <= now:
            raise HTTPException(422, "表示期限は現在より後にしてください。")
        questions = (
            list(
                self.db.scalars(
                    select(Question).where(
                        Question.question_id.in_(payload.question_ids),
                        Question.deleted_at.is_(None),
                    )
                )
            )
            if payload.question_ids
            else []
        )
        if {q.question_id for q in questions} != set(payload.question_ids):
            raise HTTPException(422, "利用できる問題を指定してください。")
        if len({q.grade for q in questions}) > 1 or any(
            q.question_type not in {"fill_in", "short_answer"} for q in questions
        ):
            raise HTTPException(422, "リンクには同じ級の穴埋め・短文記述を指定してください。")
        first_questions = (
            list(
                self.db.scalars(
                    select(FirstExamQuestion).where(
                        FirstExamQuestion.id.in_(payload.first_exam_question_ids),
                        FirstExamQuestion.deleted_at.is_(None),
                    )
                )
            )
            if payload.first_exam_question_ids
            else []
        )
        if {q.id for q in first_questions} != set(payload.first_exam_question_ids):
            raise HTTPException(422, "利用できる問題を指定してください。")
        if len({q.grade for q in first_questions}) > 1:
            raise HTTPException(422, "リンクには同じ級の1次試験問題を指定してください。")
        if payload.question_selections:
            from app.db.quiz import DatabaseQuestionRepository
            from app.services.announcement_selections import expand_selected
            from app.services.quiz import _to_public_question

            records = DatabaseQuestionRepository(self.db).find_candidates(
                questions[0].grade, [], [], payload.question_ids
            )
            if {record.id for record in records} != set(payload.question_ids):
                raise HTTPException(422, "リンクする問題の出題内容を確認してください。")
            expand_selected(
                self.db,
                [_to_public_question(q, SystemRandom()) for q in records],
                {
                    selection.question_id: selection.sub_question_ids
                    for selection in payload.question_selections
                },
            )
        if payload.mock_exam_ids:
            mocks = list(
                self.db.scalars(
                    select(MockExam).where(MockExam.mock_exam_id.in_(payload.mock_exam_ids))
                )
            )
            if len(mocks) != len(payload.mock_exam_ids) or any(
                not exam.is_published or exam.source_mock_exam_id is not None for exam in mocks
            ):
                raise HTTPException(422, "リンクする模擬試験は公開中のものを選んでください。")

    def create(self, payload: AnnouncementInput, user):
        self.validate_links(payload)
        now = datetime.now(UTC)
        row = Announcement(
            mock_exam_id=payload.mock_exam_id,
            learning_tracking_enabled=bool(payload.question_ids or payload.first_exam_question_ids),
            starts_at=payload.starts_at,
            published_at=now if payload.starts_at is None or payload.starts_at <= now else None,
            title=payload.title,
            content=payload.content,
            target_audience=payload.target_audience,
            created_by_user_id=user.id,
            created_at=now,
            expires_at=payload.expires_at,
        )
        self.db.add(row)
        flush(self.db)
        self.db.add_all(
            [
                AnnouncementMockExam(
                    announcement_id=row.announcement_id, mock_exam_id=exam_id, order_num=index
                )
                for index, exam_id in enumerate(payload.mock_exam_ids, 1)
            ]
        )
        from app.services.announcement_learning import capture_recipients

        if row.published_at is not None:
            capture_recipients(self.db, row, now)
        self.db.add_all(
            [
                AnnouncementQuestion(
                    announcement_id=row.announcement_id,
                    question_id=qid,
                    order_num=index,
                    sub_question_ids=next(
                        (
                            s.sub_question_ids
                            for s in payload.question_selections
                            if s.question_id == qid
                        ),
                        None,
                    ),
                )
                for index, qid in enumerate(payload.question_ids, 1)
            ]
        )
        self.db.add_all(
            [
                AnnouncementFirstExamQuestion(
                    announcement_id=row.announcement_id,
                    first_exam_question_id=qid,
                    order_num=index,
                )
                for index, qid in enumerate(payload.first_exam_question_ids, 1)
            ]
        )
        from app.services.notice_mock_deliveries import create_delivery

        for source_id in payload.mock_exam_ids:
            create_delivery(self.db, row, self.db.get(MockExam, source_id))
        from app.services.announcement_reviewers import apply_settings

        apply_settings(self.db, row, payload, user.id)
        commit(self.db)
        return self.public(row, user, admin=True)

    def update(self, notice_id, user, payload):
        row = self.get(notice_id, user, admin=True)
        if row.deleted_at is not None:
            raise HTTPException(400, "復元してからお知らせを変更してください。")
        self.validate_links(payload, allow_expired=True)
        previous_mock_ids = set(self.mock_exam_ids(row))
        had_normal_links = bool(
            self.question_ids(notice_id) or self.first_exam_question_ids(notice_id)
        )
        check_version(row, payload.version)
        row.title, row.content = payload.title, payload.content
        row.target_audience = payload.target_audience
        row.mock_exam_id = payload.mock_exam_id
        was_tracking = row.learning_tracking_enabled
        # 旧配信の対象者は不明。内容編集を理由に現在の利用者を過去の対象へ追加しない。
        # 通常問題を初めて追加するお知らせだけ、新しい配信として記録を開始する。
        row.learning_tracking_enabled = was_tracking or (
            not had_normal_links and bool(payload.question_ids or payload.first_exam_question_ids)
        )
        row.starts_at, row.expires_at = payload.starts_at, payload.expires_at
        # 楽観ロックを先に確定。失敗時にリンクだけが置き換わることを防ぐ。
        flush(self.db)
        for model in (AnnouncementQuestion, AnnouncementFirstExamQuestion, AnnouncementMockExam):
            self.db.execute(delete(model).where(model.announcement_id == notice_id))
        selections = {s.question_id: s.sub_question_ids for s in payload.question_selections}
        self.db.add_all(
            [
                AnnouncementQuestion(
                    announcement_id=notice_id,
                    question_id=qid,
                    order_num=index,
                    sub_question_ids=selections.get(qid),
                )
                for index, qid in enumerate(payload.question_ids, 1)
            ]
        )
        self.db.add_all(
            [
                AnnouncementFirstExamQuestion(
                    announcement_id=notice_id,
                    first_exam_question_id=qid,
                    order_num=index,
                )
                for index, qid in enumerate(payload.first_exam_question_ids, 1)
            ]
        )
        self.db.add_all(
            [
                AnnouncementMockExam(
                    announcement_id=notice_id,
                    mock_exam_id=exam_id,
                    order_num=index,
                )
                for index, exam_id in enumerate(payload.mock_exam_ids, 1)
            ]
        )
        self.db.refresh(row, attribute_names=["published_at"])
        now = datetime.now(UTC)
        due = (row.starts_at is None or row.starts_at <= now) and (
            row.expires_at is None or row.expires_at > now
        )
        from app.services.announcement_learning import capture_recipients

        if row.published_at is None and due:
            row.published_at = now
            capture_recipients(self.db, row, now)
        elif not was_tracking and row.learning_tracking_enabled and row.published_at is not None:
            capture_recipients(self.db, row, now)
        # 過去の受信者・解答・採点・完了記録は削除も再計算もしない。
        from app.services.notice_mock_deliveries import create_delivery

        for source_id in set(payload.mock_exam_ids) - previous_mock_ids:
            create_delivery(self.db, row, self.db.get(MockExam, source_id))
        from app.services.announcement_reviewers import apply_settings

        apply_settings(self.db, row, payload, user.id)
        commit(self.db)
        return self.public(row, user, admin=True)

    def remove(self, notice_id, user, version=None):
        row = self.get(notice_id, user, admin=True)
        if row.deleted_at is not None:
            raise HTTPException(400, "このお知らせは削除済みです。")
        check_version(row, version)
        row.deleted_at = datetime.now(UTC)
        commit(self.db)

    def restore(self, notice_id, user, version):
        row = self.get(notice_id, user, admin=True)
        if row.deleted_at is None:
            raise HTTPException(400, "削除済みのお知らせを選んでください。")
        check_version(row, version)
        row.deleted_at = None
        commit(self.db)
        publish_due(self.db, notice_id=notice_id)
        return self.public(row, user, admin=True)

    def check(self, notice_id, user, checked, *, method="manual"):
        self.get(notice_id, user)
        if user.role != "learner":
            raise HTTPException(403, "チェックは学習者本人が行ってください。")
        if checked:
            statement = (
                insert(AnnouncementCheck)
                .values(
                    announcement_id=notice_id,
                    user_id=user.id,
                    checked_at=datetime.now(UTC),
                    check_method=method,
                )
                .on_conflict_do_nothing(index_elements=["announcement_id", "user_id"])
            )
        else:
            statement = delete(AnnouncementCheck).where(
                AnnouncementCheck.announcement_id == notice_id, AnnouncementCheck.user_id == user.id
            )
        self.db.execute(statement)
        commit(self.db)
        return {"checked": checked}

    def complete(self, notice_id, user, session_id):
        row = self.get(notice_id, user)
        session = self.db.get(LearningSession, str(session_id))
        marker = session.fingerprints.get("_announcement") if session else None
        if (marker is not None and marker != self.delivery_key(notice_id)) or (
            marker is None and self.question_selections(notice_id)
        ):
            raise HTTPException(
                409, "リンクする問題が変更されました。お知らせから学習を開始し直してください。"
            )
        if not completed_linked_questions(
            session,
            row,
            self.question_ids(notice_id),
            user.id,
            self.first_exam_question_ids(notice_id),
        ):
            raise HTTPException(409, "リンクした問題すべての解答完了を確認できませんでした。")
        # 管理者の動作確認は配信対象者・完了人数・確認チェックへ加算しない。
        if user.role == "admin":
            return {"checked": False}
        return self.check(notice_id, user, True, method="auto")

    def practice(self, notice_id, user):
        # 既存の通常演習と同じ小問分割・保存・再開を利用する。
        from app.db.quiz import DatabaseQuestionRepository
        from app.schemas.learning_session import LearningStart, LearningState
        from app.services.learning_sessions import expand_questions
        from app.services.quiz import _to_public_question

        self.get(notice_id, user)
        first_ids = self.first_exam_question_ids(notice_id)
        if first_ids:
            first_rows = list(
                self.db.scalars(
                    select(FirstExamQuestion).where(
                        FirstExamQuestion.id.in_(first_ids),
                        FirstExamQuestion.deleted_at.is_(None),
                    )
                )
            )
            if (
                not first_ids
                or len(first_rows) != len(first_ids)
                or len({q.grade for q in first_rows}) != 1
            ):
                raise HTTPException(409, "同じ級の利用できる1次試験問題だけをリンクしてください。")
            grade = first_rows[0].grade
            records = DatabaseQuestionRepository(self.db).find_first_exam_candidates(
                grade, [], [], first_ids
            )
            by_id = {record.id: record for record in records}
            if set(by_id) != set(first_ids):
                raise HTTPException(409, "リンクした1次試験問題の出題内容を確認してください。")
            records = [by_id[qid] for qid in first_ids]
            questions = expand_questions([_to_public_question(q, SystemRandom()) for q in records])
            state = LearningState(
                start=LearningStart(
                    grade=grade, mode="random", count=None, examType="first", questionType="choice"
                ),
                questions=questions,
            ).model_dump(mode="json")
            return self._start_practice(notice_id, user, grade, state, records)

        ids = self.question_ids(notice_id)
        rows = list(
            self.db.scalars(
                select(Question).where(Question.question_id.in_(ids), Question.deleted_at.is_(None))
            )
        )
        if not ids or len(rows) != len(ids) or len({q.grade for q in rows}) != 1:
            raise HTTPException(409, "同じ級の利用できる問題だけをリンクしてください。")
        grade = rows[0].grade
        records = DatabaseQuestionRepository(self.db).find_candidates(grade, [], [], ids)
        by_id = {record.id: record for record in records}
        if set(by_id) != set(ids):
            raise HTTPException(409, "リンクした問題の出題内容を確認してください。")
        records = [by_id[qid] for qid in ids]
        from app.services.announcement_selections import expand_selected

        questions = expand_selected(
            self.db,
            [_to_public_question(q, SystemRandom()) for q in records],
            {
                selection["question_id"]: selection["sub_question_ids"]
                for selection in self.question_selections(notice_id)
            },
        )
        if not questions or {q.question_id for q in questions} != set(ids):
            raise HTTPException(409, "解答できる小問がない問題が含まれています。")
        if any(q.question_type not in {"fill_in", "short_answer"} for q in questions):
            raise HTTPException(409, "リンク学習は穴埋め・短文記述に対応しています。")
        from app.services.announcement_reviewers import current_assignment

        if user.role == "learner" and current_assignment(self.db, notice_id, user.id):
            for question in questions:
                question.peer_review_required = question.question_type == "short_answer" and any(
                    not blank.choices for blank in question.blanks
                )
        state = LearningState(
            start=LearningStart(grade=grade, mode="random", count=None), questions=questions
        ).model_dump(mode="json")
        return self._start_practice(notice_id, user, grade, state, records)

    def _start_practice(self, notice_id, user, grade, state, records):
        """リンク学習の保存済み学習を作り直し、学習の記録を始める（1 次・2 次で共通）。"""
        from app.services.announcement_learning import begin_linked_run
        from app.services.learning_sessions import fingerprints, response

        values = {
            "session_id": str(uuid4()),
            "user_id": user.id,
            "grade": grade,
            "state": state,
            "fingerprints": fingerprints(self.db, records),
            "version": 1,
            "updated_at": datetime.now(UTC),
            "last_operation": None,
            "last_payload": None,
        }
        values["fingerprints"]["_announcement"] = self.delivery_key(notice_id)
        stmt = insert(LearningSession).values(**values)
        self.db.execute(
            stmt.on_conflict_do_update(index_elements=["user_id", "grade"], set_=values)
        )
        begin_linked_run(self.db, notice_id, values["session_id"], user.id, values["updated_at"])
        commit(self.db)
        return response(self.db, self.db.get(LearningSession, values["session_id"]))

    def resume(self, notice_id, user):
        from app.services.learning_sessions import response

        self.get(notice_id, user)
        first_ids = set(self.first_exam_question_ids(notice_id))
        ids = set(self.question_ids(notice_id))
        target_ids = first_ids if first_ids else ids
        expected_exam_type = "first" if first_ids else "second"
        sessions = self.db.scalars(
            select(LearningSession)
            .where(LearningSession.user_id == user.id)
            .order_by(LearningSession.updated_at.desc())
        )
        for session in sessions:
            marker = session.fingerprints.get("_announcement")
            if marker is not None:
                if marker == self.delivery_key(notice_id):
                    return response(self.db, session)
                continue
            if self.question_selections(notice_id):
                continue
            if (
                target_ids
                and {q.get("question_id") for q in session.state.get("questions", [])} == target_ids
                and all(
                    (q.get("exam_type") or "second") == expected_exam_type
                    for q in session.state.get("questions", [])
                )
            ):
                return response(self.db, session)
        raise HTTPException(404, "このリンクの保存済み学習がありません。")
