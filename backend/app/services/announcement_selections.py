"""大問リンクの互換性を維持し、選択した小問だけを出題する。"""

from fastapi import HTTPException
from sqlalchemy import select

from app.models import SubQuestion
from app.services.learning_sessions import expand_questions


def selected_subquestions(db, question_id, ids):
    rows = list(
        db.scalars(
            select(SubQuestion).where(
                SubQuestion.question_id == question_id,
                SubQuestion.sub_question_id.in_(ids),
                SubQuestion.archived.is_(False),
            )
        )
    )
    if {row.sub_question_id for row in rows} != set(ids):
        raise HTTPException(422, "リンクする小問が削除されたか、別の大問に属しています。")
    return rows


def expand_selected(db, questions, selections):
    result = []
    for question in questions:
        ids = selections.get(question.question_id)
        if ids is None:
            result.extend(expand_questions([question]))
            continue
        rows = selected_subquestions(db, question.question_id, ids)
        numbers = {row.number for row in rows}
        # 通常演習と同じ分割を使う。共通本文・共通画像と、選択小問の画像を維持する。
        units = expand_questions([question])
        chosen = []
        for number in numbers:
            sub = next((s for s in question.sub_questions if s.number == number), None)
            if sub is None:
                raise HTTPException(422, "リンクする小問の出題内容を確認してください。")
            expected = {
                b.blank_id
                for b in question.blanks
                if b.sub_question_number == number
                or (
                    b.sub_question_number is not None
                    and b.label
                    and f"{{{{{b.label}}}}}" in sub.text
                )
            }
            unit = next(
                (
                    unit
                    for unit in units
                    if expected
                    and len(unit.sub_questions) == 1
                    and unit.sub_questions[0].number == number
                    and {b.blank_id for b in unit.blanks} == expected
                ),
                None,
            )
            if unit is None:
                raise HTTPException(422, "解答できる空欄がない小問はリンクできません。")
            chosen.append(unit)
        result.extend(sorted(chosen, key=lambda unit: unit.sub_questions[0].number))
    return result
