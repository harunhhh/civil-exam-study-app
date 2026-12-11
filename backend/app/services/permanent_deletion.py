"""対象の1件と関連記録を、影響確認のあとに完全削除する（バックアップは取らない）。"""

import hashlib
import json

from fastapi import HTTPException
from sqlalchemy import delete, func, or_, select, tuple_, update
from sqlalchemy.exc import IntegrityError

from app.db.base import Base
from app.models import (
    Announcement,
    FirstExamQuestion,
    MockExam,
    MockExamAttempt,
    MockQuestionFeedback,
    Question,
    Report,
    User,
)

TARGETS = {
    "announcements": Announcement.__table__,
    "mock-exams": MockExam.__table__,
    "reports": Report.__table__,
    "users": User.__table__,
    "questions": Question.__table__,
    "first-questions": FirstExamQuestion.__table__,
}
LABELS = {
    "announcements": "お知らせ",
    "mock_exams": "模擬試験（配信用の写しを含む）",
    "mock_exam_sections": "模擬試験の部",
    "mock_exam_items": "模擬試験の出題設定",
    "mock_exam_questions": "模擬試験の問題リンク",
    "mock_exam_reviewers": "模擬試験の採点者設定",
    "announcement_mock_exams": "お知らせの模擬試験リンク",
    "announcement_checks": "お知らせの確認記録",
    "announcement_recipients": "お知らせの配信対象",
    "announcement_learning_runs": "お知らせの学習記録",
    "announcement_questions": "お知らせの2次問題リンク",
    "announcement_first_exam_questions": "お知らせの1次問題リンク",
    "announcement_reviewers": "お知らせの採点者設定",
    "announcement_answer_assignments": "お知らせの解答採点割当",
    "users": "利用者",
    "questions": "2次問題",
    "first_exam_questions": "1次問題",
    "blanks": "解答欄",
    "choices": "選択肢",
    "answer_logs": "解答履歴",
    "first_exam_answer_logs": "1次解答履歴",
    "peer_reviews": "採点結果",
    "mock_exam_attempts": "模擬試験の受験記録",
    "learning_sessions": "保存した学習",
    "reports": "問題修正の報告",
    "question_revisions": "問題の変更履歴",
    "sessions": "ログイン状態",
    "experience_answers": "経験記述の解答",
    "mock_question_feedback": "模擬試験の採点結果",
    "question_images": "問題画像の登録",
    "blank_images": "解答画像の登録",
}


def _mock_ids(db, kind, record_id):
    if kind == "mock-exams":
        ids = {record_id}
    elif kind == "announcements":
        ids = set(
            db.scalars(select(MockExam.mock_exam_id).where(MockExam.announcement_id == record_id))
        )
    else:
        return set()
    # 配信時に作られた独立した写しも削除対象として確認する。
    pending = ids.copy()
    while pending:
        children = (
            set(
                db.scalars(
                    select(MockExam.mock_exam_id).where(MockExam.source_mock_exam_id.in_(pending))
                )
            )
            - ids
        )
        ids.update(children)
        pending = children
    return ids


def _scope(db, kind, record_id, actor_id):
    table = TARGETS.get(kind)
    if table is None:
        raise HTTPException(404, "完全削除の対象が見つかりません。")
    key = next(iter(table.primary_key))
    row = db.execute(select(table).where(key == record_id)).mappings().first()
    if row is None:
        raise HTTPException(404, "完全削除の対象が見つかりません。")
    if "deleted_at" in row and row["deleted_at"] is None:
        raise HTTPException(409, "先に削除済みにした対象だけ、完全削除できます。")
    if kind == "users" and record_id == actor_id:
        raise HTTPException(409, "ログイン中の自分自身は完全削除できません。")
    conditions = {table.name: [key == record_id]}
    queue = [(table, key == record_id, {table.name})]

    def include(name, condition):
        child = Base.metadata.tables[name]
        conditions.setdefault(name, []).append(condition)
        queue.append((child, condition, {name}))

    mock_ids = _mock_ids(db, kind, record_id)
    attempts = MockExamAttempt.__table__
    if mock_ids:
        include("mock_exams", MockExam.mock_exam_id.in_(mock_ids))
        include("mock_exam_attempts", attempts.c.mock_exam_id.in_(mock_ids))
        # 模擬試験からの参照はRESTRICT。リンクだけ消し、お知らせ本文は残す。
        links = Base.metadata.tables["announcement_mock_exams"]
        include(links.name, links.c.mock_exam_id.in_(mock_ids))
    if kind == "users":
        include(attempts.name, attempts.c.user_id == record_id)
    if attempts.name in conditions:
        feedback = MockQuestionFeedback.__table__
        include(
            feedback.name,
            feedback.c.attempt_id.in_(
                select(attempts.c.attempt_id).where(or_(*conditions[attempts.name]))
            ),
        )
    for parent, condition, seen in queue:
        for child in Base.metadata.tables.values():
            for constraint in child.foreign_key_constraints:
                elements = list(constraint.elements)
                if (
                    constraint.referred_table is not parent
                    or constraint.ondelete != "CASCADE"
                    or child.name in seen
                ):
                    continue
                # 複合外部キーは列を組として照合する（section_keyだけで他の模試を拾わない）。
                local = [fk.parent for fk in elements]
                remote = [fk.column for fk in elements]
                child_condition = tuple_(*local).in_(select(*remote).where(condition))
                conditions.setdefault(child.name, []).append(child_condition)
                queue.append((child, child_condition, seen | {child.name}))
    counts = {
        name: db.scalar(
            select(func.count()).select_from(Base.metadata.tables[name]).where(or_(*expressions))
        )
        for name, expressions in conditions.items()
    }
    blockers = []
    retained = {}
    # 内容変更や同じ件数の入れ替えも検出するため、関連行の内容を指紋に含める。
    snapshot = {}
    for name, expressions in conditions.items():
        snapshot[name] = [
            dict(item)
            for item in db.execute(
                select(Base.metadata.tables[name]).where(or_(*expressions))
            ).mappings()
        ]
    for parent_name, expressions in conditions.items():
        parent = Base.metadata.tables[parent_name]
        for child in Base.metadata.tables.values():
            for fk in child.foreign_keys:
                if fk.column.table is not parent:
                    continue
                affected = fk.parent.in_(select(fk.column).where(or_(*expressions)))
                if child.name in conditions:
                    affected = affected & ~or_(*conditions[child.name])
                count = db.scalar(select(func.count()).select_from(child).where(affected))
                if not count:
                    continue
                # 模擬試験リンクは明示的に解除する。解答本文などのSET NULLはDBに任せる。
                unlinked = (
                    bool(mock_ids)
                    and child.name == "announcements"
                    and (fk.parent.name == "mock_exam_id")
                )
                if fk.ondelete == "SET NULL" or unlinked:
                    retained[child.name] = retained.get(child.name, 0) + count
                    snapshot[f"retained:{child.name}:{fk.parent.name}"] = [
                        dict(item) for item in db.execute(select(child).where(affected)).mappings()
                    ]
                elif fk.ondelete == "RESTRICT":
                    blockers.append(
                        "模擬試験の出題に使われています。先に模擬試験の出題から外してください。"
                        if child.name == "mock_exam_items"
                        else "ほかの記録から参照されているため、先に参照先の設定を変更してください。"
                    )
    if kind == "users":
        title = row["name"]
    elif kind in {"announcements", "mock-exams"}:
        title = row["title"]
    elif kind == "reports":
        title = f"修正報告 #{record_id}：{row['content'][:100]}"
    else:
        title = f"{row['grade']}級・{row['year']}年度・問題{row['number']}"
    # SELECTの行順に依存しない指紋。
    snapshot = {
        name: sorted(json.dumps(item, sort_keys=True, default=str) for item in rows)
        for name, rows in snapshot.items()
    }
    fingerprint = hashlib.sha256(
        json.dumps({"rows": snapshot, "blockers": sorted(set(blockers))}, sort_keys=True).encode()
    ).hexdigest()

    def groups(values):
        result = {}
        for name, count in values.items():
            if count:
                label = LABELS.get(name, "その他の関連記録")
                result[label] = result.get(label, 0) + count
        return [{"label": label, "count": count} for label, count in result.items()]

    return (
        table,
        key,
        {
            "title": title,
            "fingerprint": fingerprint,
            "related": groups(counts),
            "retained": groups(retained),
            "blockers": sorted(set(blockers)),
        },
    )


def preview(db, kind, record_id, actor_id):
    return _scope(db, kind, record_id, actor_id)[2]


def permanently_delete(db, kind, record_id, actor_id, fingerprint, confirmation):
    if confirmation is not True and confirmation != "完全削除":
        raise HTTPException(422, "確認画面の実行ボタンで完全削除を確定してください。")
    # 削除直前の影響確認と削除を同じ書き込みロック下で行う。
    # 1 件ずつの完全削除ではバックアップを取らない（Bさんの決定、11/13）。
    # 定期のバックアップ（scripts/backup_db.py）と 1 年後の一括削除（purge_deleted.py）は別。
    db.rollback()
    try:
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")
        table, key, impact = _scope(db, kind, record_id, actor_id)
        if impact["fingerprint"] != fingerprint:
            raise HTTPException(
                409, "対象や関連記録が更新されています。影響を確認し直してください。"
            )
        if impact["blockers"]:
            raise HTTPException(409, impact["blockers"][0])
        mock_ids = _mock_ids(db, kind, record_id)
        attempt_condition = (
            MockExamAttempt.mock_exam_id.in_(mock_ids)
            if mock_ids
            else MockExamAttempt.user_id == record_id
            if kind == "users"
            else None
        )
        if attempt_condition is not None:
            db.execute(
                delete(MockQuestionFeedback).where(
                    MockQuestionFeedback.attempt_id.in_(
                        select(MockExamAttempt.attempt_id).where(attempt_condition)
                    )
                )
            )
            db.execute(delete(MockExamAttempt).where(attempt_condition))
        if mock_ids:
            links = Base.metadata.tables["announcement_mock_exams"]
            db.execute(delete(links).where(links.c.mock_exam_id.in_(mock_ids)))
            db.execute(
                update(Announcement)
                .where(Announcement.mock_exam_id.in_(mock_ids))
                .values(mock_exam_id=None, version=Announcement.version + 1)
            )
            # 同時に削除する写しどうしのRESTRICT参照を解除してから削除する。
            db.execute(
                update(MockExam)
                .where(MockExam.mock_exam_id.in_(mock_ids))
                .values(source_mock_exam_id=None)
            )
            db.execute(delete(MockExam).where(MockExam.mock_exam_id.in_(mock_ids)))
        if kind != "mock-exams":
            db.execute(delete(table).where(key == record_id))
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            409, "参照されている記録があるため、完全削除しませんでした。"
        ) from error
    except Exception:
        db.rollback()
        raise
    return {"deleted": True}
