"""問題検索・無作為抽出・選択肢シャッフル。

Repository経由でSQLiteの問題を読み込む。
このモジュールに会社の問題文・正答を直接記述しないこと。
"""

from collections.abc import Sequence
from dataclasses import dataclass
from random import Random, SystemRandom
from typing import Literal, Protocol

from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.quiz import (
    FiltersResponse,
    FilterSubfield,
    QuizBlank,
    QuizImage,
    QuizQuestion,
    QuizRequest,
    QuizSessionResponse,
    QuizSubQuestion,
)


@dataclass(frozen=True)
class BlankRecord:
    """非公開の採点情報も含む内部用データ構造。"""

    id: int
    label: str
    correct_answer: str
    alt_answers: tuple[str, ...] = ()
    choices: tuple[str, ...] | None = None
    sub_question_number: int | None = None
    choice_images: dict | None = None


@dataclass(frozen=True)
class SubQuestionRecord:
    number: int
    text: str


@dataclass(frozen=True)
class QuestionRecord:
    id: int
    grade: Literal[1, 2]
    year: int
    field: str
    text: str
    blanks: tuple[BlankRecord, ...]
    number: int | None = None
    # 問題の図。（ラベル, URL）の組を登録した順に
    images: tuple[tuple[str | None, str], ...] = ()
    # 分類と小問。初期値があるので、これらを知らない Repository もそのまま使える
    subfield_id: int | None = None
    subfield: str | None = None
    question_type: str = "fill_in"
    sub_questions: tuple[SubQuestionRecord, ...] = ()
    image_sub_numbers: tuple[int | None, ...] = ()
    exam_type: str = "second"
    period: str | None = None


@dataclass(frozen=True)
class SubfieldOption:
    id: int
    field: str
    theme: str
    name: str


@dataclass(frozen=True)
class FilterOptions:
    grades: tuple[Literal[1, 2], ...]
    years: tuple[int, ...]
    fields: tuple[str, ...]
    subfields: tuple[SubfieldOption, ...] = ()


class QuestionRepository(Protocol):
    """DB担当と共有する必要のある検索インターフェース（暫定）。"""

    def get_filter_options(
        self, grade: int | None = None, exam_type: str = "second"
    ) -> FilterOptions: ...

    def find_candidates(
        self, grade: int, years: list[int], fields: list[str]
    ) -> Sequence[QuestionRecord]: ...

    def find_wrong_candidates(
        self, user_id: int, grade: int, years: list[int], fields: list[str]
    ) -> Sequence[QuestionRecord]: ...


def get_question_repository(db: Session = Depends(get_db)) -> QuestionRepository:
    from app.db.quiz import DatabaseQuestionRepository

    return DatabaseQuestionRepository(db)


def build_filters(
    repo: QuestionRepository, grade: int | None = None, exam_type: str = "second"
) -> FiltersResponse:
    try:
        options = repo.get_filter_options(grade, exam_type=exam_type)
    except TypeError:
        options = repo.get_filter_options(grade)
    return FiltersResponse(
        grades=sorted(set(options.grades)),
        years=sorted(set(options.years), reverse=True),
        fields=list(dict.fromkeys(options.fields)),
        subfields=[
            FilterSubfield(subfield_id=s.id, field=s.field, theme=s.theme, name=s.name)
            for s in dict.fromkeys(options.subfields)
        ],
    )


def _to_public_question(question: QuestionRecord, rng: Random) -> QuizQuestion:
    """回答・別解を除去し、公開フィールドだけを組み立てる。"""
    blanks = []
    for blank in question.blanks:
        choices = None
        if blank.choices is not None:
            choices = list(blank.choices)
            if question.question_type != "choice":
                rng.shuffle(choices)
                # シャッフルしても偶然元と同じ並びになった場合は、異なる並びにする。
                if len(choices) > 1 and choices == list(blank.choices):
                    choices[0], choices[-1] = choices[-1], choices[0]
        blanks.append(
            QuizBlank(
                blank_id=blank.id,
                label=blank.label,
                choices=choices,
                sub_question_number=blank.sub_question_number,
                choice_images=blank.choice_images or {},
            )
        )

    return QuizQuestion(
        question_id=question.id,
        grade=question.grade,
        year=question.year,
        field=question.field,
        number=question.number,
        text=question.text,
        images=[
            QuizImage(
                label=label,
                url=url,
                sub_question_number=question.image_sub_numbers[index]
                if index < len(question.image_sub_numbers)
                else None,
            )
            for index, (label, url) in enumerate(question.images)
        ],
        blanks=blanks,
        subfield=question.subfield,
        question_type=question.question_type,
        exam_type=question.exam_type,
        period=question.period,
        sub_questions=[
            QuizSubQuestion(number=s.number, text=s.text) for s in question.sub_questions
        ],
    )


def _matches_new_conditions(question: QuestionRecord, payload: QuizRequest) -> bool:
    """小分類・形式での絞り込み。Repository の約束を変えないよう、ここで絞る。"""
    if payload.period and (question.period or "") != payload.period:
        return False
    if payload.subfield_ids and question.subfield_id not in payload.subfield_ids:
        return False
    if not payload.question_types:
        if payload.exam_type == "first":
            return True
        # 形式の指定がないとき（今の画面）は記述を出さない。記述の出し方と採点を決めるまでは、
        # 一字一句の一致で採点するとほぼ不正解になるため
        return question.question_type != "short_answer"
    return question.question_type in payload.question_types


def build_quiz(
    payload: QuizRequest,
    repo: QuestionRepository,
    rng: Random | None = None,
    *,
    user_id: int | None = None,
) -> QuizSessionResponse:
    """指定条件の問題を重複なしで選び、出題用に加工する。"""
    if payload.mode == "wrong_only" and user_id is None:
        raise HTTPException(401, "ログインしてください。")
    random_source = rng if rng is not None else SystemRandom()
    # DB実装では抽選後の詳細だけを取得する。従来のRepository・テスト用実装も使用可能。
    sample_candidates = getattr(repo, "sample_candidates", None)
    if callable(sample_candidates):
        selected = sample_candidates(payload, random_source, user_id)
        return QuizSessionResponse(
            questions=[_to_public_question(question, random_source) for question in selected]
        )
    if payload.mode == "wrong_only":
        candidates = repo.find_wrong_candidates(
            user_id, payload.grade, payload.years, payload.fields
        )
    else:
        candidates = repo.find_candidates(payload.grade, payload.years, payload.fields)

    if payload.mode == "mock_exam":
        target_years = payload.years
        if target_years and len(target_years) == 1:
            filtered = [c for c in candidates if c.year in target_years]
        else:
            # テンプレート形式：各設問・大問番号(number)ごとに候補プールからランダムに1問選定
            eligible = [c for c in candidates if not target_years or c.year in target_years]
            numbers = sorted({c.number for c in eligible if c.number is not None})
            if numbers:
                filtered = []
                for num in numbers:
                    num_candidates = [c for c in eligible if c.number == num]
                    if num_candidates:
                        filtered.append(random_source.choice(num_candidates))
            else:
                all_years = sorted({c.year for c in candidates if c.grade == payload.grade})
                chosen_years = [random_source.choice(all_years)] if all_years else []
                filtered = [c for c in candidates if c.year in chosen_years]
        filtered.sort(key=lambda q: (q.number or 0, q.id))
        return QuizSessionResponse(
            questions=[_to_public_question(question, random_source) for question in filtered]
        )

    # DB JOINで同じ問題が複数行になった場合にも同一問題を重複出題しない。
    distinct: dict[int, QuestionRecord] = {}
    for candidate in candidates:
        if _matches_new_conditions(candidate, payload) and not (
            payload.mode == "year_order" and payload.exam_type == "second" and candidate.number == 1
        ):
            distinct.setdefault(candidate.id, candidate)

    if payload.mode == "year_order":
        selected = sorted(
            distinct.values(), key=lambda q: (q.year, q.period or "", q.number or 0, q.id)
        )
    else:
        amount = min(payload.count, len(distinct))
        selected = random_source.sample(list(distinct.values()), amount)
    return QuizSessionResponse(
        questions=[_to_public_question(question, random_source) for question in selected]
    )
