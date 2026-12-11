"""分野管理。利用中の問題がある分野は消せない。削除済みの問題だけなら未分類に移して消す。"""

from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Field, Question, Subfield
from app.schemas.fields import FieldInput
from app.services.database import commit


def public_field(field: Field):
    return {"field_id": field.field_id, "name": field.name, "display_order": field.display_order}


def save_field(db: Session, payload: FieldInput, field_id: int | None = None):
    field = db.get(Field, field_id) if field_id is not None else Field()
    if field is None:
        raise HTTPException(404, "分野が見つかりません。")
    other = db.scalar(select(Field).where(Field.name == payload.name))
    if other and other.field_id != field_id:
        raise HTTPException(400, "この分野名は既に登録されています。")
    if field_id is None or field.name != payload.name:
        # 大分類名は小分類名とも重ねない（名前を新しく付けるときだけ確かめる）
        used = db.scalar(select(Subfield).where(Subfield.name == payload.name))
        if used:
            owner = db.get(Field, used.field_id)
            raise HTTPException(
                400,
                f"この名前は大分類「{owner.name if owner else ''}」の小分類として登録されています。"
                "別の名前にしてください。",
            )
    field.name, field.display_order = payload.name, payload.display_order
    db.add(field)
    commit(db)
    return public_field(field)


def delete_field(db: Session, field_id: int):
    field = db.get(Field, field_id)
    if field is None:
        raise HTTPException(404, "分野が見つかりません。")
    questions = db.scalars(select(Question).where(Question.field_id == field_id)).all()
    if any(q.deleted_at is None for q in questions):
        raise HTTPException(400, "問題が残っている分野は削除できません。")
    # 削除済みの問題しか残っていなければ、その問題を未分類に移してから消す
    unclassify_deleted(questions, f"大分類「{field.name}」", clear_field=True)
    db.flush()
    db.delete(field)
    commit(db)


NOTE_LIMIT = 2000  # classification_note の上限（QuestionInput と同じ）


def unclassify_deleted(questions, label: str, *, clear_field: bool) -> None:
    """削除済みの問題の分類を外す。復元したときに元の分類がわかるよう、メモに残す。"""
    for question in questions:
        question.subfield_id = None
        if clear_field:
            question.field_id = None
        note = f"{label}を削除したため未分類にした（{datetime.now(UTC):%Y-%m-%d}）"
        joined = f"{question.classification_note}\n{note}" if question.classification_note else note
        question.classification_note = joined[-NOTE_LIMIT:]
        # 開いている編集画面の古い内容で上書きされないよう、更新回数を進める
        question.version += 1


def reorder_fields(db: Session, field_ids: list[int]):
    fields = db.scalars(select(Field)).all()
    if len(field_ids) != len(set(field_ids)) or set(field_ids) != {f.field_id for f in fields}:
        raise HTTPException(
            409, "分野一覧が変更されています。一覧を再読み込みして並び替えてください。"
        )
    by_id = {field.field_id: field for field in fields}
    for index, field_id in enumerate(field_ids):
        by_id[field_id].display_order = index
    commit(db)
    return {"items": [public_field(by_id[field_id]) for field_id in field_ids]}
