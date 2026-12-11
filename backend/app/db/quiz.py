"""実DBから問題をまとめて読み、出題サービスへ渡す。"""

from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.db.database_url import DATA_DIR
from app.models import (
    AltAnswer,
    AnswerLog,
    Blank,
    BlankImage,
    Choice,
    Field,
    FirstExamAnswerLog,
    FirstExamQuestion,
    Question,
    QuestionImage,
    Subfield,
    SubQuestion,
    User,
)
from app.schemas.quiz import QuizRequest
from app.services.database import UNCLASSIFIED_FIELD
from app.services.first_exam_mock_sources import choices_of, public_choice_images, public_images
from app.services.quiz import (
    BlankRecord,
    FilterOptions,
    QuestionRecord,
    SubfieldOption,
    SubQuestionRecord,
)


def question_image_url(question_id: int, question_image_id: int) -> str:
    return f"/api/questions/{question_id}/images/{question_image_id}"


def image_file(image: QuestionImage | BlankImage) -> Path:
    """問題・解答の図のファイルを、data/images の中に限って返す。"""
    base = (DATA_DIR / "images").resolve()
    candidate = (DATA_DIR / image.image_path).resolve()
    if not candidate.is_relative_to(base) or candidate.suffix.lower() not in {
        ".png",
        ".jpg",
        ".jpeg",
        ".gif",
        ".webp",
    }:
        raise HTTPException(400, "図の保存先が正しくありません。")
    if not candidate.is_file():
        raise HTTPException(404, "図が見つかりません。")
    return candidate


class DatabaseQuestionRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_filter_options(
        self, grade: int | None = None, exam_type: str = "second"
    ) -> FilterOptions:
        if exam_type == "first":
            statement = (
                select(FirstExamQuestion.grade, FirstExamQuestion.year, Field.name)
                .where(FirstExamQuestion.deleted_at.is_(None))
                .outerjoin(Field, FirstExamQuestion.field_id == Field.field_id)
                .distinct()
            )
            if grade is not None:
                statement = statement.where(FirstExamQuestion.grade == grade)
            rows = self.db.execute(statement.order_by(Field.display_order, Field.field_id)).all()
            # 出題できる問題がある小分類だけを、大分類・小分類の表示順で出す（2次と同じ）
            subfield_statement = (
                select(Subfield, Field.name)
                .join(Field, Subfield.field_id == Field.field_id)
                .join(FirstExamQuestion, FirstExamQuestion.subfield_id == Subfield.subfield_id)
                .where(FirstExamQuestion.deleted_at.is_(None))
                .distinct()
            )
            if grade is not None:
                subfield_statement = subfield_statement.where(FirstExamQuestion.grade == grade)
            subfield_rows = self.db.execute(
                subfield_statement.order_by(
                    Field.display_order,
                    Field.field_id,
                    Subfield.display_order,
                    Subfield.subfield_id,
                )
            ).all()
            return FilterOptions(
                tuple(g for g, _, _ in rows),
                tuple(y for _, y, _ in rows),
                tuple(dict.fromkeys(name for _, _, name in rows if name is not None)),
                tuple(
                    SubfieldOption(s.subfield_id, field_name, s.theme, s.name)
                    for s, field_name in subfield_rows
                ),
            )
        # 大分類が空の問題も級・年度の候補に入れるため、外部結合にする
        statement = (
            select(Question.grade, Question.year, Field.name)
            .outerjoin(Field)
            .where(Question.deleted_at.is_(None))
            .distinct()
        )
        if grade is not None:
            statement = statement.where(Question.grade == grade)
        rows = self.db.execute(statement.order_by(Field.display_order, Field.field_id)).all()
        # 出題できる問題がある小分類だけを、大分類・小分類の表示順で出す
        subfield_statement = (
            select(Subfield, Field.name)
            .join(Field, Subfield.field_id == Field.field_id)
            .join(Question, Question.subfield_id == Subfield.subfield_id)
            .where(Question.deleted_at.is_(None))
            .distinct()
        )
        if grade is not None:
            subfield_statement = subfield_statement.where(Question.grade == grade)
        subfield_rows = self.db.execute(
            subfield_statement.order_by(
                Field.display_order, Field.field_id, Subfield.display_order, Subfield.subfield_id
            )
        ).all()
        return FilterOptions(
            tuple(grade for grade, _, _ in rows),
            tuple(year for _, year, _ in rows),
            # 分野の候補には、決まっている大分類だけを出す
            tuple(dict.fromkeys(name for _, _, name in rows if name is not None)),
            tuple(
                SubfieldOption(s.subfield_id, field_name, s.theme, s.name)
                for s, field_name in subfield_rows
            ),
        )

    def find_wrong_candidates(self, user_id: int, grade: int, years: list[int], fields: list[str]):
        ids = set(
            self.db.scalars(
                select(Blank.question_id)
                .join(AnswerLog, AnswerLog.blank_id == Blank.blank_id)
                .join(User, AnswerLog.user_id == User.user_id)
                .where(
                    AnswerLog.user_id == user_id,
                    Blank.archived.is_(False),
                    AnswerLog.is_correct.is_(False),
                    User.deleted_at.is_(None),
                )
            )
        )
        return [
            question
            for question in self.find_candidates(grade, years, fields)
            if question.id in ids
        ]

    def find_first_exam_candidates(
        self, grade: int, years: list[int], fields: list[str], question_ids=None
    ) -> list[QuestionRecord]:
        statement = (
            select(FirstExamQuestion, Field.name)
            .outerjoin(Field, FirstExamQuestion.field_id == Field.field_id)
            .where(FirstExamQuestion.grade == grade, FirstExamQuestion.deleted_at.is_(None))
        )
        if years:
            statement = statement.where(FirstExamQuestion.year.in_(years))
        if fields:
            statement = statement.where(Field.name.in_(fields))
        if question_ids is not None:
            statement = statement.where(FirstExamQuestion.id.in_(question_ids))
        rows = self.db.execute(
            statement.order_by(
                FirstExamQuestion.year.desc(), FirstExamQuestion.number, FirstExamQuestion.id
            )
        ).all()
        records = []
        for row, field_name in rows:
            choices = tuple(choices_of(row))
            correct_ans = choices[row.correct_choice - 1]
            blank = BlankRecord(
                id=row.id,
                label="1",
                correct_answer=correct_ans,
                choices=choices,
                choice_images=public_choice_images(row),
            )
            images = tuple((image["label"], image["url"]) for image in public_images(row))
            records.append(
                QuestionRecord(
                    id=row.id,
                    grade=row.grade,
                    year=row.year,
                    field=field_name or UNCLASSIFIED_FIELD,
                    text=row.text,
                    blanks=(blank,),
                    number=row.number,
                    images=images,
                    question_type="choice",
                    exam_type="first",
                    period=row.period,
                    subfield_id=row.subfield_id,
                )
            )
        return records

    def _mock_exam_ids(
        self,
        rng,
        id_column,
        number_column,
        year_column,
        base_cond: list,
        target_years: list[int],
        template_cond: list | None = None,
    ) -> list[int]:
        """模擬試験の形で出す問題の ID を選ぶ（1 次・2 次で共通）。

        - 年度が 1 つだけ指定されていれば、その年度の問題を番号順に全部
        - それ以外は、番号ごとに候補から 1 問ずつ（template_cond はここからだけ効く）
        - 番号で選べなければ、年度を 1 つ選び、その年度の問題を番号順に全部
        """
        if target_years and len(target_years) == 1:
            return list(
                self.db.scalars(
                    select(id_column)
                    .where(*base_cond, year_column.in_(target_years))
                    .order_by(number_column, id_column)
                )
            )
        cond = [*base_cond, *(template_cond or [])]
        if target_years:
            cond.append(year_column.in_(target_years))
        numbers = list(
            self.db.scalars(
                select(number_column)
                .where(*cond, number_column.is_not(None))
                .distinct()
                .order_by(number_column)
            )
        )
        ids = []
        for num in numbers:
            candidate_ids = list(
                self.db.scalars(select(id_column).where(*cond, number_column == num))
            )
            if candidate_ids:
                ids.append(rng.choice(candidate_ids))
        if ids:
            return ids
        avail_years = list(self.db.scalars(select(year_column).where(*cond).distinct()))
        if not avail_years:
            return []
        chosen_year = [rng.choice(avail_years)]
        return list(
            self.db.scalars(
                select(id_column)
                .where(*cond, year_column.in_(chosen_year))
                .order_by(number_column, id_column)
            )
        )

    def sample_candidates(self, payload: QuizRequest, rng, user_id: int | None):
        """IDで抽選または年度順に選び、対象の問題の詳細だけを読む。"""
        if payload.exam_type == "first":
            statement = (
                select(FirstExamQuestion.id)
                .outerjoin(Field, FirstExamQuestion.field_id == Field.field_id)
                .where(
                    FirstExamQuestion.grade == payload.grade, FirstExamQuestion.deleted_at.is_(None)
                )
            )
            if payload.years:
                statement = statement.where(FirstExamQuestion.year.in_(payload.years))
            if payload.fields:
                statement = statement.where(Field.name.in_(payload.fields))
            if payload.period:
                statement = statement.where(FirstExamQuestion.period == payload.period)
            if payload.subfield_ids:
                statement = statement.where(FirstExamQuestion.subfield_id.in_(payload.subfield_ids))
            if payload.mode == "wrong_only":
                wrong_ids = select(FirstExamAnswerLog.question_id).where(
                    FirstExamAnswerLog.user_id == user_id,
                    FirstExamAnswerLog.is_correct.is_(False),
                )
                statement = statement.where(FirstExamQuestion.id.in_(wrong_ids))
            if payload.mode == "mock_exam":
                target_years = payload.years
                ids = self._mock_exam_ids(
                    rng,
                    FirstExamQuestion.id,
                    FirstExamQuestion.number,
                    FirstExamQuestion.year,
                    [
                        FirstExamQuestion.deleted_at.is_(None),
                        FirstExamQuestion.grade == payload.grade,
                    ],
                    target_years,
                    # 期の指定は、番号ごとに選ぶときだけ効かせる（今までどおり）
                    [FirstExamQuestion.period == payload.period] if payload.period else [],
                )
                if not ids:
                    return []
                records = self.find_first_exam_candidates(
                    payload.grade, target_years or [], [], ids
                )
                by_id = {record.id: record for record in records}
                return [by_id[qid] for qid in ids if qid in by_id]

            if payload.mode == "year_order":
                chosen = list(
                    self.db.scalars(
                        statement.order_by(
                            FirstExamQuestion.year,
                            FirstExamQuestion.period,
                            FirstExamQuestion.number,
                            FirstExamQuestion.id,
                        )
                    )
                )
            else:
                ids = list(self.db.scalars(statement.order_by(FirstExamQuestion.id)))
                chosen = rng.sample(ids, min(payload.count, len(ids)))
            if not chosen:
                return []
            records = self.find_first_exam_candidates(
                payload.grade, payload.years, payload.fields, chosen
            )
            by_id = {record.id: record for record in records}
            return [by_id[qid] for qid in chosen if qid in by_id]
        statement = (
            select(Question.question_id)
            .outerjoin(Field, Question.field_id == Field.field_id)
            .where(
                Question.deleted_at.is_(None),
                Question.grade == payload.grade,
                exists().where(
                    Blank.question_id == Question.question_id, Blank.archived.is_(False)
                ),
            )
        )
        if payload.years:
            statement = statement.where(Question.year.in_(payload.years))
        if payload.fields:
            statement = statement.where(Field.name.in_(payload.fields))
        if payload.subfield_ids:
            statement = statement.where(Question.subfield_id.in_(payload.subfield_ids))
        if payload.question_types:
            statement = statement.where(Question.question_type.in_(payload.question_types))
        else:
            # 形式の指定がないとき（今の画面）は記述を出さない（services/quiz.py と同じ決まり）
            statement = statement.where(Question.question_type != "short_answer")
        if payload.mode != "mock_exam":
            # 自己採点の対象（記述・誤り訂正）で、正答も解答図も登録されていない空欄がある問題は出題しない
            statement = statement.where(
                Question.question_type.not_in(["short_answer", "correction"])
                | ~exists().where(
                    Blank.question_id == Question.question_id,
                    Blank.archived.is_(False),
                    Blank.correct_answer == "",
                    ~exists().where(
                        BlankImage.blank_id == Blank.blank_id,
                        BlankImage.purpose != "alternative",
                    ),
                )
            )
        if payload.mode == "wrong_only":
            wrong_ids = (
                select(Blank.question_id)
                .join(AnswerLog, AnswerLog.blank_id == Blank.blank_id)
                .join(User, AnswerLog.user_id == User.user_id)
                .where(
                    AnswerLog.user_id == user_id,
                    Blank.archived.is_(False),
                    AnswerLog.is_correct.is_(False),
                    User.deleted_at.is_(None),
                )
            )
            statement = statement.where(Question.question_id.in_(wrong_ids))
        if payload.mode == "mock_exam":
            target_years = payload.years
            ids = self._mock_exam_ids(
                rng,
                Question.question_id,
                Question.number,
                Question.year,
                [
                    Question.deleted_at.is_(None),
                    Question.grade == payload.grade,
                    exists().where(
                        Blank.question_id == Question.question_id, Blank.archived.is_(False)
                    ),
                ],
                target_years,
            )
            if not ids:
                return []
            records = self.find_candidates(payload.grade, target_years or [], [], ids)
            by_id = {record.id: record for record in records}
            return [by_id[qid] for qid in ids if qid in by_id]

        if payload.mode == "year_order":
            # 二次の問題1（経験記述）は年度別の演習に含めない。
            chosen = list(
                self.db.scalars(
                    statement.where(Question.number != 1).order_by(
                        Question.year, Question.number, Question.question_id
                    )
                )
            )
        else:
            ids = list(self.db.scalars(statement.order_by(Question.question_id)))
            chosen = rng.sample(ids, min(payload.count, len(ids)))
        if not chosen:
            return []
        records = self.find_candidates(payload.grade, payload.years, payload.fields, chosen)
        by_id = {record.id: record for record in records}
        return [by_id[question_id] for question_id in chosen if question_id in by_id]

    def find_candidates(self, grade: int, years: list[int], fields: list[str], question_ids=None):
        statement = (
            # 分類が未確認・要確認の問題も出題する決まりなので、大分類が空の問題も外部結合で残す
            select(Question, Field.name, Subfield.name)
            .outerjoin(Field, Question.field_id == Field.field_id)
            .outerjoin(Subfield, Question.subfield_id == Subfield.subfield_id)
            .where(Question.deleted_at.is_(None), Question.grade == grade)
        )
        if years:
            statement = statement.where(Question.year.in_(years))
        if fields:
            statement = statement.where(Field.name.in_(fields))
        if question_ids is not None:
            statement = statement.where(Question.question_id.in_(question_ids))
        rows = self.db.execute(statement.order_by(Question.question_id)).all()
        ids = [q.question_id for q, _, _ in rows]
        sub_questions = self.db.scalars(
            select(SubQuestion)
            .where(SubQuestion.question_id.in_(ids), SubQuestion.archived.is_(False))
            .order_by(SubQuestion.question_id, SubQuestion.number)
        ).all()
        sub_number = {s.sub_question_id: s.number for s in sub_questions}
        subs_by_question: dict[int, list[SubQuestionRecord]] = {}
        for s in sub_questions:
            subs_by_question.setdefault(s.question_id, []).append(
                SubQuestionRecord(s.number, s.text)
            )
        blanks = self.db.scalars(
            select(Blank)
            .where(Blank.question_id.in_(ids), Blank.archived.is_(False))
            .order_by(Blank.blank_id)
        ).all()
        blank_ids = [blank.blank_id for blank in blanks]
        choices = self.db.scalars(
            select(Choice).where(Choice.blank_id.in_(blank_ids)).order_by(Choice.choice_id)
        ).all()
        alternatives = self.db.scalars(
            select(AltAnswer)
            .where(AltAnswer.blank_id.in_(blank_ids))
            .order_by(AltAnswer.alt_answer_id)
        ).all()
        image_sub_numbers: dict[int, list[int | None]] = {}
        images_by_question: dict[int, list[tuple[str | None, str]]] = {}
        for image in self.db.scalars(
            select(QuestionImage)
            .where(QuestionImage.question_id.in_(ids))
            .order_by(QuestionImage.question_id, QuestionImage.question_image_id)
        ):
            image_sub_numbers.setdefault(image.question_id, []).append(
                image.sub_question_number or None
            )
            images_by_question.setdefault(image.question_id, []).append(
                (image.label, question_image_url(image.question_id, image.question_image_id))
            )
        choices_by_blank: dict[int, list[str]] = {}
        alternatives_by_blank: dict[int, list[str]] = {}
        blanks_by_question: dict[int, list[BlankRecord]] = {}
        for choice in choices:
            choices_by_blank.setdefault(choice.blank_id, []).append(choice.text)
        for alternative in alternatives:
            alternatives_by_blank.setdefault(alternative.blank_id, []).append(alternative.text)
        for blank in blanks:
            blanks_by_question.setdefault(blank.question_id, []).append(
                BlankRecord(
                    blank.blank_id,
                    blank.label,
                    blank.correct_answer,
                    tuple(alternatives_by_blank.get(blank.blank_id, [])),
                    tuple(choices_by_blank[blank.blank_id])
                    if blank.blank_id in choices_by_blank
                    else None,
                    sub_number.get(blank.sub_question_id),
                )
            )
        return [
            QuestionRecord(
                q.question_id,
                q.grade,
                q.year,
                field or UNCLASSIFIED_FIELD,
                q.text,
                tuple(blanks_by_question.get(q.question_id, [])),
                number=q.number,
                images=tuple(images_by_question.get(q.question_id, [])),
                subfield_id=q.subfield_id,
                subfield=subfield,
                question_type=q.question_type,
                sub_questions=tuple(subs_by_question.get(q.question_id, [])),
                image_sub_numbers=tuple(image_sub_numbers.get(q.question_id, [])),
            )
            for q, field, subfield in rows
            if blanks_by_question.get(q.question_id)
        ]
