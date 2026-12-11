"""解説の追記（改訂履歴）サービス。

APIからはこの関数を呼び、既存の解説をUPDATEせず新規レコードを追加する。
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Blank
from app.schemas.explanations import ExplanationRequest
from app.services.database import commit, utc
from app.services.questions import target_question


@dataclass(frozen=True)
class ExplanationRevision:
    """保存済みの解説改訂。変更履歴を表すため不変にする。"""

    id: int
    question_id: int
    blank_id: int | None
    body: str
    created_by: int
    created_at: datetime


class ExplanationRepository(Protocol):
    """DB担当が実装する永続化インターフェース。"""

    def add_revision(
        self, *, question_id: int, blank_id: int | None, body: str, created_by: int
    ) -> ExplanationRevision:
        """UPDATEせずINSERTし、新しく作った解説改訂を返す。"""
        ...


def append_explanation_revision(
    repository: ExplanationRepository,
    *,
    question_id: int,
    blank_id: int | None,
    body: str,
    created_by: int,
) -> ExplanationRevision:
    """有効な解説を1件追加。既存改訂を破棄・上書きしない。"""
    if question_id <= 0:
        raise ValueError("question_idには正の整数が必要です。")
    if blank_id is not None and blank_id <= 0:
        raise ValueError("blank_idには正の整数が必要です。")
    if created_by <= 0:
        raise ValueError("created_byには正の整数が必要です。")
    cleaned_body = body.strip()
    if not cleaned_body:
        raise ValueError("解説本文は空にできません。")

    return repository.add_revision(
        question_id=question_id,
        blank_id=blank_id,
        body=cleaned_body,
        created_by=created_by,
    )


def update_explanations(db: Session, question_id: int, payload: ExplanationRequest, actor_id: int):
    from app.db.explanations import DatabaseExplanationRepository

    target_question(db, question_id)
    valid_ids = set(
        db.scalars(
            select(Blank.blank_id).where(
                Blank.question_id == question_id, Blank.archived.is_(False)
            )
        )
    )
    if any(item.blank_id not in valid_ids for item in payload.explanations):
        raise HTTPException(400, "この問題に属する空欄を指定してください。")
    repository = DatabaseExplanationRepository(db)
    revisions = [
        append_explanation_revision(
            repository,
            question_id=question_id,
            blank_id=item.blank_id,
            body=item.body,
            created_by=actor_id,
        )
        for item in payload.explanations
    ]
    commit(db)
    return {
        "explanations": [
            {
                "explanation_id": revision.id,
                "blank_id": revision.blank_id,
                "body": revision.body,
                "updated_by": revision.created_by,
                "updated_at": utc(revision.created_at),
            }
            for revision in revisions
        ]
    }
