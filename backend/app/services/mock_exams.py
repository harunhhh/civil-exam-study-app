"""F31の部・時間・混合出題を保存する。受験開始とは独立した管理設定。"""

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models import (
    ExperienceFormat,
    FirstExamQuestion,
    MockExam,
    MockExamItem,
    MockExamQuestion,
    MockExamSection,
    Question,
    SubQuestion,
    User,
)
from app.schemas.mock_exams import MockExamInput
from app.services.database import commit, flush, utc


def validate_exam_references(payload: MockExamInput, questions, reviewer):
    if len(questions) != len(payload.question_ids) or any(
        row.deleted_at is not None
        or row.grade != int(payload.grade)
        or getattr(row, "exam_type", "second")
        != ("first" if payload.exam_stage == "1" else "second")
        for row in questions
    ):
        raise HTTPException(422, "選択した級・1次／2次に合う利用可能な問題を指定してください。")
    if payload.reviewer_user_id is not None and (
        reviewer is None or reviewer.deleted_at is not None
    ):
        raise HTTPException(422, "利用中のユーザを採点者に指定してください。")


class MockExamStore:
    def __init__(self, db: Session):
        self.db = db
        # 一覧のときだけ、ページの模擬試験の関連をまとめて読んで持つ（preload を参照）
        self._pre = None

    def preload(self, rows):
        """一覧で使う問題・セクション・項目を、ページの分まとめて読む（1 件ずつだと 4 本以上）。"""
        exam_ids = [row.mock_exam_id for row in rows]
        pre = {
            "ids": set(exam_ids),
            "question_ids": {},
            "questions": {},
            "sections": {},
            "items": {},
        }
        if exam_ids:
            for link in self.db.scalars(
                select(MockExamQuestion)
                .where(MockExamQuestion.mock_exam_id.in_(exam_ids))
                .order_by(
                    MockExamQuestion.mock_exam_id,
                    MockExamQuestion.order_num,
                    MockExamQuestion.question_id,
                )
            ):
                pre["question_ids"].setdefault(link.mock_exam_id, []).append(link.question_id)
            question_ids = {qid for ids in pre["question_ids"].values() for qid in ids}
            if question_ids:
                pre["questions"] = {
                    question.question_id: question
                    for question in self.db.scalars(
                        select(Question).where(Question.question_id.in_(question_ids))
                    )
                }
            for part in self.db.scalars(
                select(MockExamSection).where(MockExamSection.mock_exam_id.in_(exam_ids))
            ):
                pre["sections"].setdefault(part.mock_exam_id, []).append(part)
            for item in self.db.scalars(
                select(MockExamItem).where(MockExamItem.mock_exam_id.in_(exam_ids))
            ):
                pre["items"].setdefault((item.mock_exam_id, item.section_key), []).append(item)
        self._pre = pre

    def _preloaded(self, exam_id):
        return self._pre if self._pre is not None and exam_id in self._pre["ids"] else None

    def public(self, row):
        pre = self._preloaded(row.mock_exam_id)
        if pre:
            ids = list(pre["question_ids"].get(row.mock_exam_id, []))
            # IN で読んだときと同じ、問題 ID の小さい順・重複なし
            summaries = [
                pre["questions"][qid] for qid in sorted(set(ids)) if qid in pre["questions"]
            ]
        else:
            ids = list(
                self.db.scalars(
                    select(MockExamQuestion.question_id)
                    .where(MockExamQuestion.mock_exam_id == row.mock_exam_id)
                    .order_by(MockExamQuestion.order_num, MockExamQuestion.question_id)
                )
            )
            summaries = list(self.db.scalars(select(Question).where(Question.question_id.in_(ids))))
        return {
            "mock_exam_id": row.mock_exam_id,
            "title": row.title,
            "grade": row.grade,
            "exam_stage": row.exam_stage,
            "grading_mode": row.grading_mode,
            "sections": self.sections(row, ids),
            "time_limit_minutes": row.time_limit_minutes,
            "question_ids": ids,
            "question_summaries": [
                {
                    "question_id": question.question_id,
                    "grade": question.grade,
                    "year": question.year,
                    "number": question.number,
                }
                for question in summaries
            ],
            "reviewer_user_id": row.reviewer_user_id,
            "is_published": row.is_published,
            "updated_at": utc(row.updated_at),
        }

    def sections(self, row, legacy_ids):
        pre = self._preloaded(row.mock_exam_id)
        sections = (
            list(pre["sections"].get(row.mock_exam_id, []))
            if pre
            else list(
                self.db.scalars(
                    select(MockExamSection).where(MockExamSection.mock_exam_id == row.mock_exam_id)
                )
            )
        )
        if not sections:
            return [
                {
                    "key": "main",
                    "time_limit_minutes": row.time_limit_minutes,
                    "items": [
                        {"question_id": qid, "experience_format_id": None} for qid in legacy_ids
                    ],
                }
            ]
        order = {"main": 0, "morning": 1, "afternoon": 2}
        result = []
        for part in sorted(sections, key=lambda part: order[part.section_key]):
            entries = {
                item.order_num: item
                for item in (
                    pre["items"].get((row.mock_exam_id, part.section_key), [])
                    if pre
                    else self.db.scalars(
                        select(MockExamItem).where(
                            MockExamItem.mock_exam_id == row.mock_exam_id,
                            MockExamItem.section_key == part.section_key,
                        )
                    )
                )
            }
            result.append(
                {
                    "key": part.section_key,
                    "time_limit_minutes": part.time_limit_minutes,
                    "items": [
                        {
                            "question_id": entries[i].question_id,
                            **(
                                {"first_exam_question_id": entries[i].first_exam_question_id}
                                if entries[i].first_exam_question_id is not None
                                else {}
                            ),
                            "experience_format_id": entries[i].experience_format_id,
                            **(
                                {"sub_question_number": entries[i].sub_question_number}
                                if entries[i].sub_question_number is not None
                                else {}
                            ),
                        }
                        if i in entries
                        else None
                        for i in range(1, part.slot_count + 1)
                    ],
                }
            )
        return result

    def listing(self, page, published: bool | None = None):
        # お知らせの配信分は元の模試一覧に重複させず、お知らせから管理する。
        query = select(MockExam).where(MockExam.source_mock_exam_id.is_(None))
        if published is not None:
            query = query.where(MockExam.is_published == published)
        rows = self.db.scalars(
            query.order_by(MockExam.title.asc(), MockExam.mock_exam_id.asc())
            .offset((page - 1) * 20)
            .limit(21)
        ).all()
        self.preload(rows[:20])
        try:
            items = [self.public(row) for row in rows[:20]]
        finally:
            self._pre = None
        return {"items": items, "has_more": len(rows) > 20}

    def save(self, payload: MockExamInput, exam_id: int | None = None):
        questions = (
            list(
                self.db.scalars(
                    select(Question).where(Question.question_id.in_(payload.question_ids))
                )
            )
            if payload.question_ids
            else []
        )
        reviewer = self.db.get(User, payload.reviewer_user_id) if payload.reviewer_user_id else None
        validate_exam_references(payload, questions, reviewer)
        first_ids = {
            item.first_exam_question_id
            for part in (payload.sections or [])
            for item in part.items
            if item and item.first_exam_question_id is not None
        }
        first_questions = (
            list(
                self.db.scalars(
                    select(FirstExamQuestion).where(
                        FirstExamQuestion.id.in_(first_ids), FirstExamQuestion.deleted_at.is_(None)
                    )
                )
            )
            if first_ids
            else []
        )
        if len(first_questions) != len(first_ids) or any(
            row.grade != int(payload.grade) for row in first_questions
        ):
            raise HTTPException(422, "選択した級の一次問題を指定してください。")
        format_ids = {
            item.experience_format_id
            for section in (payload.sections or [])
            for item in section.items
            if item is not None and item.experience_format_id
        }
        formats = (
            list(
                self.db.scalars(
                    select(ExperienceFormat).where(
                        ExperienceFormat.experience_format_id.in_(format_ids)
                    )
                )
            )
            if format_ids
            else []
        )
        if len(formats) != len(format_ids) or any(row.grade != payload.grade for row in formats):
            raise HTTPException(422, "選択した級の経験記述フォーマットを指定してください。")
        requested_subs = {
            (item.question_id, item.sub_question_number)
            for part in (payload.sections or [])
            for item in part.items
            if item is not None and item.sub_question_number is not None
        }
        if requested_subs:
            available_subs = {
                (row.question_id, row.number)
                for row in self.db.scalars(
                    select(SubQuestion).where(
                        SubQuestion.question_id.in_(payload.question_ids),
                        SubQuestion.archived.is_(False),
                    )
                )
            }
            if requested_subs - available_subs:
                raise HTTPException(422, "選択した小問が見つかりません。問題を選び直してください。")
        now = datetime.now(UTC)
        values = {
            key: getattr(payload, key)
            for key in (
                "title",
                "grade",
                "exam_stage",
                "grading_mode",
                "time_limit_minutes",
                "reviewer_user_id",
                "is_published",
            )
        }
        if exam_id is None:
            row = MockExam(**values, created_at=now, updated_at=now)
            self.db.add(row)
            flush(self.db)
            exam_id = row.mock_exam_id
        else:
            row = self.db.get(MockExam, exam_id)
            if row is None:
                raise HTTPException(404, "模擬試験が見つかりません。")
            if payload.expected_updated_at is None:
                raise HTTPException(422, "編集開始時の更新日時を指定してください。")
            row_updated_at = getattr(row, "updated_at", None)
            if row_updated_at:
                now = max(now, utc(row_updated_at) + timedelta(microseconds=1))
            changed = self.db.execute(
                update(MockExam)
                .where(
                    MockExam.mock_exam_id == exam_id,
                    MockExam.updated_at == payload.expected_updated_at,
                )
                .values(**values, updated_at=now)
                .execution_options(synchronize_session=False)
            )
            if changed.rowcount != 1:
                self.db.rollback()
                raise HTTPException(409, "ほかの人が更新しました。一覧を読み直してください。")
            self.db.execute(
                delete(MockExamQuestion).where(MockExamQuestion.mock_exam_id == exam_id)
            )
        self.db.add_all(
            [
                MockExamQuestion(mock_exam_id=exam_id, question_id=qid, order_num=index)
                for index, qid in enumerate(payload.question_ids, 1)
            ]
        )
        self.db.execute(delete(MockExamItem).where(MockExamItem.mock_exam_id == exam_id))
        self.db.execute(delete(MockExamSection).where(MockExamSection.mock_exam_id == exam_id))
        # 古いクライアントからの保存でも新しい出題構成を常に同じ内容へ更新する。
        parts = payload.sections
        if parts is None:
            from app.schemas.mock_exams import MockExamItemInput, MockExamSectionInput

            parts = [
                MockExamSectionInput(
                    key="main",
                    time_limit_minutes=payload.time_limit_minutes,
                    items=[MockExamItemInput(question_id=qid) for qid in payload.question_ids],
                )
            ]
        for section in parts:
            self.db.add(
                MockExamSection(
                    mock_exam_id=exam_id,
                    section_key=section.key,
                    time_limit_minutes=section.time_limit_minutes,
                    slot_count=len(section.items),
                )
            )
        flush(self.db)
        for section in parts:
            self.db.add_all(
                [
                    MockExamItem(
                        mock_exam_id=exam_id,
                        section_key=section.key,
                        order_num=index,
                        question_id=item.question_id,
                        first_exam_question_id=item.first_exam_question_id,
                        sub_question_number=item.sub_question_number,
                        experience_format_id=item.experience_format_id,
                    )
                    for index, item in enumerate(section.items, 1)
                    if item is not None
                ]
            )
        commit(self.db)
        self.db.refresh(row)
        return self.public(row)


def validate_configuration(**values):
    from pydantic import ValidationError

    from app.services.mock_exam_guidance import mock_exam_input_message

    try:
        return MockExamInput(**values)
    except ValidationError as exc:
        raise HTTPException(422, mock_exam_input_message(exc.errors())) from None
