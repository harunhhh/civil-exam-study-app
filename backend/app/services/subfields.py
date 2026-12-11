"""小分類の管理。利用中の問題が使っている小分類は消せない。削除済みの問題だけなら、
その問題の小分類を外して消す。使われている小分類は（削除済みの問題でも）別の大分類へ移せない。"""

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Field, Question, Subfield
from app.schemas.subfields import SubfieldInput
from app.services.database import commit
from app.services.fields import unclassify_deleted


def subfield_listing(field_id: int | None = None):
    statement = select(Subfield).join(Field, Subfield.field_id == Field.field_id)
    if field_id is not None:
        statement = statement.where(Subfield.field_id == field_id)
    return statement.order_by(
        Field.display_order, Field.field_id, Subfield.display_order, Subfield.subfield_id
    )


def public_subfield(db: Session, subfield: Subfield):
    return public_subfields(db, [subfield])[0]


def public_subfields(db: Session, subfields) -> list[dict]:
    """小分類をまとめて返す。大分類の名前は IN で 1 回だけ読む。

    1 件ずつ db.get(Field, …) で読むと、読んだ大分類をセッションがすぐ忘れるため、
    同じ大分類でも小分類の数だけ SELECT が出ていた。
    """
    field_ids = {subfield.field_id for subfield in subfields}
    names = (
        dict(
            db.execute(select(Field.field_id, Field.name).where(Field.field_id.in_(field_ids)))
            .tuples()
            .all()
        )
        if field_ids
        else {}
    )
    return [
        {
            "subfield_id": subfield.subfield_id,
            "field_id": subfield.field_id,
            "field": names.get(subfield.field_id),
            "theme": subfield.theme,
            "name": subfield.name,
            "display_order": subfield.display_order,
        }
        for subfield in subfields
    ]


def _question_using(db: Session, subfield_id: int) -> Question | None:
    # 利用中の問題を先に見つけ、なければ削除済みの問題を返す（メッセージを分けるため）
    return db.scalar(
        select(Question)
        .where(Question.subfield_id == subfield_id)
        .order_by(Question.deleted_at.is_not(None))
    )


def _in_use_message(question: Question, action: str) -> str:
    if question.deleted_at:
        return f"削除済みの問題が使っている小分類は{action}できません（完全に削除されるまで残ります）。"
    return f"問題が使っている小分類は{action}できません。先に問題の小分類を変えてください。"


def _check_name_unused(db: Session, name: str, subfield_id: int | None) -> None:
    """小分類名は、どの大分類名とも、ほかのどの小分類名（別の大分類のものも含む）とも重ねない。"""
    if db.scalar(select(Field.field_id).where(Field.name == name)) is not None:
        raise HTTPException(400, "この名前は大分類として登録されています。別の名前にしてください。")
    other = db.scalar(select(Subfield).where(Subfield.name == name))
    if other and other.subfield_id != subfield_id:
        field = db.get(Field, other.field_id)
        raise HTTPException(
            400, f"この小分類名は大分類「{field.name if field else ''}」に既に登録されています。"
        )


def save_subfield(db: Session, payload: SubfieldInput, subfield_id: int | None = None):
    subfield = db.get(Subfield, subfield_id) if subfield_id is not None else Subfield()
    if subfield is None:
        raise HTTPException(404, "小分類が見つかりません。")
    if db.get(Field, payload.field_id) is None:
        raise HTTPException(400, "大分類が存在しません。")
    if subfield_id is None or subfield.name != payload.name:
        # 名前を新しく付けるときだけ確かめる（既存の重複があっても並び替えなどは止めない）
        _check_name_unused(db, payload.name, subfield_id)
    if subfield_id is not None and subfield.field_id != payload.field_id:
        # 問題は（大分類, 小分類）の組で指しているので、使われている小分類を別の大分類へ移すと食い違う
        question = _question_using(db, subfield_id)
        if question:
            raise HTTPException(400, _in_use_message(question, "別の大分類へ移すことは"))
    subfield.field_id = payload.field_id
    subfield.theme = payload.theme
    subfield.name = payload.name
    subfield.display_order = payload.display_order
    db.add(subfield)
    commit(db)
    return public_subfield(db, subfield)


def delete_subfield(db: Session, subfield_id: int):
    subfield = db.get(Subfield, subfield_id)
    if subfield is None:
        raise HTTPException(404, "小分類が見つかりません。")
    questions = db.scalars(select(Question).where(Question.subfield_id == subfield_id)).all()
    active = next((q for q in questions if q.deleted_at is None), None)
    if active:
        raise HTTPException(400, _in_use_message(active, "削除"))
    # 削除済みの問題しか残っていなければ、その問題の小分類を外してから消す
    unclassify_deleted(questions, f"小分類「{subfield.name}」", clear_field=False)
    db.flush()
    db.delete(subfield)
    commit(db)


def reorder_subfields(db: Session, field_id: int, subfield_ids: list[int]):
    subfields = db.scalars(select(Subfield).where(Subfield.field_id == field_id)).all()
    if len(subfield_ids) != len(set(subfield_ids)) or set(subfield_ids) != {
        s.subfield_id for s in subfields
    }:
        raise HTTPException(
            409, "小分類の一覧が変更されています。一覧を再読み込みして並び替えてください。"
        )
    by_id = {s.subfield_id: s for s in subfields}
    for index, subfield_id in enumerate(subfield_ids):
        by_id[subfield_id].display_order = index
    commit(db)
    return {"items": public_subfields(db, [by_id[subfield_id] for subfield_id in subfield_ids])}
