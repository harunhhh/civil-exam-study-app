"""論理削除と空欄IDを維持する問題管理。"""

from datetime import UTC, datetime

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from sqlalchemy import delete, exists, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.models import (
    AltAnswer,
    AnswerLog,
    Blank,
    BlankImage,
    Choice,
    Explanation,
    Field,
    KeyPoint,
    Question,
    QuestionImage,
    QuestionRevision,
    Subfield,
    SubQuestion,
)
from app.schemas.questions import QuestionInput, blank_labels, blank_mismatch_message
from app.services.database import (
    SAVE_CONFLICT_MESSAGE,
    UNCLASSIFIED_FIELD,
    check_version,
    commit,
    require_restorable,
    utc,
)
from app.services.image_files import mark_stale, remove_unused_files


def target_question(db: Session, question_id: int, include_deleted=False):
    question = db.get(Question, question_id)
    if question is None or (not include_deleted and question.deleted_at is not None):
        raise HTTPException(404, "問題が見つかりません。")
    return question


def public_question(db: Session, question: Question, *, editor=False):
    return public_questions(db, [question], editor=editor)[0]


def public_questions(db: Session, questions, *, editor=False) -> list[dict]:
    """問題をまとめて読み、1 問ずつ public_question と同じ形で返す。

    一覧で 1 問ずつ読むと、問題の数だけ SQL が増える（1 問あたり約 10 本）。
    ここではページの問題の ID で IN を使い、種類ごとに 1 本ずつ読む。
    """
    if not questions:
        return []
    question_ids = [question.question_id for question in questions]
    blanks_by_question: dict[int, list[Blank]] = {}
    for blank in db.scalars(
        select(Blank)
        .where(Blank.question_id.in_(question_ids), Blank.archived.is_(False))
        .order_by(Blank.blank_id)
    ):
        blanks_by_question.setdefault(blank.question_id, []).append(blank)
    sub_questions_by_question: dict[int, list[SubQuestion]] = {}
    for sub_question in db.scalars(
        select(SubQuestion)
        .where(SubQuestion.question_id.in_(question_ids), SubQuestion.archived.is_(False))
        .order_by(SubQuestion.question_id, SubQuestion.number)
    ):
        sub_questions_by_question.setdefault(sub_question.question_id, []).append(sub_question)
    sub_number = {
        s.sub_question_id: s.number
        for sub_questions in sub_questions_by_question.values()
        for s in sub_questions
    }
    ids = [blank.blank_id for blanks in blanks_by_question.values() for blank in blanks]
    alternatives: dict[int, list[str]] = {}
    choices: dict[int, list[str]] = {}
    explanations: dict[int, str] = {}
    key_points: dict[int, list[str]] = {}
    blank_images: dict[int, list[dict]] = {}
    if ids:
        for record in db.scalars(
            select(AltAnswer).where(AltAnswer.blank_id.in_(ids)).order_by(AltAnswer.alt_answer_id)
        ):
            alternatives.setdefault(record.blank_id, []).append(record.text)
        for record in db.scalars(
            select(Choice).where(Choice.blank_id.in_(ids)).order_by(Choice.choice_id)
        ):
            choices.setdefault(record.blank_id, []).append(record.text)
        for record in db.scalars(
            select(KeyPoint)
            .where(KeyPoint.blank_id.in_(ids))
            .order_by(KeyPoint.blank_id, KeyPoint.display_order)
        ):
            key_points.setdefault(record.blank_id, []).append(record.text)
        for record in db.scalars(
            select(BlankImage)
            .where(BlankImage.blank_id.in_(ids))
            .order_by(BlankImage.blank_id, BlankImage.blank_image_id)
        ):
            blank_images.setdefault(record.blank_id, []).append(
                {
                    "image_id": record.blank_image_id,
                    "purpose": record.purpose,
                    "label": record.label,
                    "image_path": record.image_path,
                }
            )
        latest = (
            select(
                Explanation.blank_id,
                Explanation.body,
                func.row_number()
                .over(
                    partition_by=Explanation.blank_id,
                    order_by=(Explanation.updated_at.desc(), Explanation.explanation_id.desc()),
                )
                .label("position"),
            )
            .where(Explanation.blank_id.in_(ids))
            .subquery()
        )
        explanations = dict(
            db.execute(select(latest.c.blank_id, latest.c.body).where(latest.c.position == 1)).all()
        )
    # 大分類が空の問題（要確認など）もあるので、空なら「未分類」として返す
    field_ids = {q.field_id for q in questions if q.field_id is not None}
    fields = (
        {f.field_id: f for f in db.scalars(select(Field).where(Field.field_id.in_(field_ids)))}
        if field_ids
        else {}
    )
    subfield_ids = {q.subfield_id for q in questions if q.subfield_id is not None}
    subfields = (
        {
            s.subfield_id: s
            for s in db.scalars(select(Subfield).where(Subfield.subfield_id.in_(subfield_ids)))
        }
        if subfield_ids
        else {}
    )
    # 問題の図（何枚でも）。登録した順
    images_by_question: dict[int, list[dict]] = {}
    for image in db.scalars(
        select(QuestionImage)
        .where(QuestionImage.question_id.in_(question_ids))
        .order_by(QuestionImage.question_image_id)
    ):
        images_by_question.setdefault(image.question_id, []).append(
            {
                "image_id": image.question_image_id,
                "sub_question_number": image.sub_question_number or None,
                "label": image.label,
                "image_path": image.image_path,
            }
        )
    reserved_labels: dict[int, list[str]] = {}
    if editor:
        for question_id, label in db.execute(
            select(Blank.question_id, Blank.label).where(Blank.question_id.in_(question_ids))
        ):
            reserved_labels.setdefault(question_id, []).append(label)
    items = []
    for question in questions:
        result = []
        for blank in blanks_by_question.get(question.question_id, []):
            result.append(
                {
                    "blank_id": blank.blank_id,
                    "label": blank.label,
                    "correct_answer": blank.correct_answer,
                    "alt_answers": alternatives.get(blank.blank_id, []),
                    "choices": choices.get(blank.blank_id) or None,
                    "explanation": explanations.get(blank.blank_id),
                    "sub_question_number": sub_number.get(blank.sub_question_id),
                    # 記述で答える数と採点のポイント。今の画面は使わない
                    "answer_count": blank.answer_count,
                    "key_points": key_points.get(blank.blank_id, []),
                    # 解答の図。採点のあとに正答と一緒に見せる
                    "images": blank_images.get(blank.blank_id, []),
                }
            )
        field = fields.get(question.field_id)
        subfield = subfields.get(question.subfield_id)
        items.append(
            {
                "question_id": question.question_id,
                "created_at": utc(question.created_at) if question.created_at else None,
                "grade": question.grade,
                "year": question.year,
                "number": question.number,
                "field_id": question.field_id,
                "field": field.name if field else UNCLASSIFIED_FIELD,
                "text": question.text,
                "images": images_by_question.get(question.question_id, []),
                "deleted_at": utc(question.deleted_at) if question.deleted_at else None,
                "blanks": result,
                # 分類と小問のために足した項目。今の画面は使わない
                "subfield_id": question.subfield_id,
                "subfield": subfield.name if subfield else None,
                "question_type": question.question_type,
                "classification_status": question.classification_status,
                "classification_note": question.classification_note,
                "sub_questions": [
                    {
                        "number": s.number,
                        "text": s.text,
                        **({"sub_question_id": s.sub_question_id} if editor else {}),
                    }
                    for s in sub_questions_by_question.get(question.question_id, [])
                ],
                "editor_state": question.editor_state,
                **(
                    {"reserved_labels": reserved_labels.get(question.question_id, [])}
                    if editor
                    else {}
                ),
                "exam_section": question.exam_section,
                "source": question.source,
                # 編集の保存で送り返すと、ほかの人が先に保存していたときに409になる
                "version": question.version,
            }
        )
    return items


def _find_question_for_save(db: Session, payload: QuestionInput, question_id: int | None):
    """新規作成・編集・復元の保存対象を取得する。"""
    existing = db.scalar(
        select(Question).where(
            Question.grade == payload.grade,
            Question.year == payload.year,
            Question.number == payload.number,
        )
    )
    restored = False
    if question_id is None:
        if existing and existing.deleted_at is None:
            raise HTTPException(400, "同じ級・年度・問題番号が既に登録されています。")
        if existing:
            require_restorable(existing.deleted_at)
            question = existing
            restored = True
        else:
            question = Question()
    else:
        question = target_question(db, question_id)
        if existing and existing.question_id != question_id:
            raise HTTPException(400, "同じ級・年度・問題番号が既に登録されています。")
    return question, restored


def _plan_blank_updates(db: Session, question: Question, blanks, preserve_removed=False):
    """既存空欄と入力を対応付け、変更してよいか確認する。"""
    old = (
        db.scalars(select(Blank).where(Blank.question_id == question.question_id)).all()
        if question.question_id
        else []
    )
    by_label = {blank.label: blank for blank in old}
    by_id = {blank.blank_id: blank for blank in old}
    assignments = []
    assigned_ids = set()
    for incoming in blanks:
        blank = by_id.get(incoming.blank_id) if incoming.blank_id else by_label.get(incoming.label)
        if incoming.blank_id and blank is None:
            raise HTTPException(
                400, "編集対象の空欄が見つかりません。問題を開き直してから編集してください。"
            )
        if blank:
            if blank.label != incoming.label:
                raise HTTPException(
                    400,
                    f"空欄（{blank.label}）の記号は、履歴との対応を保つため変更できません。問題文・正答・選択肢は編集できます。",
                )
            assigned_ids.add(blank.blank_id)
        assignments.append((incoming, blank))
    removed = [blank for blank in old if blank.blank_id not in assigned_ids and not blank.archived]
    for blank in removed:
        has_history = bool(db.scalar(select(exists().where(AnswerLog.blank_id == blank.blank_id))))
        has_explanation = bool(
            db.scalar(select(exists().where(Explanation.blank_id == blank.blank_id)))
        )
        if (has_history or has_explanation) and not preserve_removed:
            reason = "・".join(
                name
                for name, present in [("解答履歴", has_history), ("解説", has_explanation)]
                if present
            )
            raise HTTPException(
                400,
                f"空欄（{blank.label}）には{reason}があるため削除できません。正答や選択肢は編集できます。問題全体を使わなくする場合は、問題の削除を選んでください。",
            )
    return assignments, removed


def _check_labels_with_saved_sub_questions(
    db: Session, question: Question, payload: QuestionInput
) -> list[SubQuestion]:
    """今の画面で小問のある問題を編集すると、前文だけが送られてくる。

    そのときは DB にある小問の文も含めて、空欄記号を照合する。使用中の小問の一覧を返す。

    アーカイブ済みの小問（取り込みで作り直す前の版。解答履歴のために残す）は返さない。
    返した一覧は、小問の保存・削除の判定に使うので、前の版が混ざると「画面の一覧にない
    小問」として消す対象になってしまう。前の版が要る取り込みの保存は、別に読む。
    """
    existing_subs = (
        db.scalars(
            select(SubQuestion).where(
                SubQuestion.question_id == question.question_id,
                SubQuestion.archived.is_(False),
            )
        ).all()
        if question.question_id
        else []
    )
    question_type = (
        payload.question_type
        if "question_type" in payload.model_fields_set
        else question.question_type
    )
    # 記述は本文に {{ }} がなくてもよい（QuestionInput と同じ）
    if (
        question_type not in {"short_answer", "experience"}
        and payload.sub_questions is None
        and not blank_labels(payload.text)
    ):
        markers = set().union(
            blank_labels(payload.text),
            *(blank_labels(s.text) for s in existing_subs),
        )
        message = blank_mismatch_message(markers, {b.label for b in payload.blanks})
        if message:
            raise HTTPException(400, message)
    return existing_subs


def _save_blank_answers(
    db: Session, question: Question, assignments, sub_ids: dict[int, int] | None = None
):
    """空欄IDを保って正答・選択肢・別解を更新する。小問の番号が来たら、その小問に属させる。"""
    for incoming, blank in assignments:
        if blank is None:
            blank = Blank(question_id=question.question_id, label=incoming.label)
            db.add(blank)
        blank.archived = False
        blank.correct_answer = incoming.correct_answer
        if sub_ids is not None and "sub_question_number" in incoming.model_fields_set:
            blank.sub_question_id = (
                sub_ids[incoming.sub_question_number]
                if incoming.sub_question_number is not None
                else None
            )
        db.flush()
        db.execute(delete(Choice).where(Choice.blank_id == blank.blank_id))
        db.execute(delete(AltAnswer).where(AltAnswer.blank_id == blank.blank_id))
        db.add_all([Choice(blank_id=blank.blank_id, text=text) for text in incoming.choices or []])
        db.add_all([AltAnswer(blank_id=blank.blank_id, text=text) for text in incoming.alt_answers])
        sent = incoming.model_fields_set
        if "answer_count" in sent:
            blank.answer_count = incoming.answer_count
        if "key_points" in sent:
            db.execute(delete(KeyPoint).where(KeyPoint.blank_id == blank.blank_id))
            db.add_all(
                [
                    KeyPoint(blank_id=blank.blank_id, display_order=order, text=text)
                    for order, text in enumerate(incoming.key_points or [], start=1)
                ]
            )
        if "images" in sent:
            # 置き換える前の図のファイルは、どこからも使われなくなったら commit のあとで消す
            mark_stale(
                db,
                db.scalars(
                    select(BlankImage.image_path).where(BlankImage.blank_id == blank.blank_id)
                ),
            )
            db.execute(delete(BlankImage).where(BlankImage.blank_id == blank.blank_id))
            db.add_all(
                [
                    BlankImage(
                        blank_id=blank.blank_id,
                        label=image.label,
                        image_path=image.image_path,
                        purpose=image.purpose,
                    )
                    for image in incoming.images or []
                ]
            )


def _save_question_images(db: Session, question: Question, payload: QuestionInput) -> None:
    """問題の図を、送られてきた一覧で置き換える。送られてこなければ今のまま。"""
    if "images" not in payload.model_fields_set:
        return
    mark_stale(
        db,
        db.scalars(
            select(QuestionImage.image_path).where(
                QuestionImage.question_id == question.question_id
            )
        ),
    )
    db.execute(delete(QuestionImage).where(QuestionImage.question_id == question.question_id))
    db.add_all(
        [
            QuestionImage(
                question_id=question.question_id,
                label=image.label,
                image_path=image.image_path,
                sub_question_number=image.sub_question_number or 0,
            )
            for image in payload.images or []
        ]
    )


def save_question(
    db: Session, payload: QuestionInput, question_id: int | None = None, *, commit_changes=True
):
    """入力を確認し、問題と空欄を保存する。commitは最後にまとめて行う。

    分類・形式・確認状態・小問は、送られてきたときだけ変える（今の画面は送らない）。
    """
    if payload.field_id is not None and db.get(Field, payload.field_id) is None:
        raise HTTPException(400, "分野が存在しません。")
    sent = payload.model_fields_set
    question, restored = _find_question_for_save(db, payload, question_id)
    if question.question_id is not None and payload.preserve_removed:
        db.add(
            QuestionRevision(
                question_id=question.question_id,
                operation="save",
                snapshot=jsonable_encoder(public_question(db, question, editor=True)),
            )
        )
    assignments, removed = _plan_blank_updates(
        db, question, payload.blanks, payload.preserve_removed
    )
    existing_subs = _check_labels_with_saved_sub_questions(db, question, payload)
    _require_destinations_for_removed_sub_questions(payload, existing_subs, assignments)
    image_numbers = (
        {image.sub_question_number or 0 for image in payload.images or []}
        if "images" in sent
        else set(
            db.scalars(
                select(QuestionImage.sub_question_number).where(
                    QuestionImage.question_id == question.question_id
                )
            )
        )
    )
    valid_numbers = (
        {sub.number for sub in payload.sub_questions}
        if payload.sub_questions is not None
        else {sub.number for sub in existing_subs}
    )
    if not image_numbers <= {0, *valid_numbers}:
        raise HTTPException(400, "削除する小問の画像を外すか、表示先を変更してください。")
    for key in ("grade", "year", "number", "field_id", "text"):
        setattr(question, key, getattr(payload, key))
    apply_classification(db, question, payload, sent)
    if question.question_id is not None:
        # 書き込みの直前に比べる。先に version を変えると、途中の読み込みで自動の書き込みが
        # 起き、同時に保存したときの衝突が下の try の外で起きてしまう
        check_version(question, payload.version)
    question.deleted_at = None
    db.add(question)
    try:
        db.flush()
    except IntegrityError as error:
        db.rollback()
        # 同じ級・年度・番号の問題を2人が同時に登録すると、上の確認では見つからず、ここで重複になる
        if "UNIQUE" in str(error.orig):
            raise HTTPException(400, "同じ級・年度・問題番号が既に登録されています。") from None
        raise HTTPException(400, "同じ内容が既に存在するか、参照先が存在しません。") from None
    except StaleDataError:
        # 同じ問題を2人が同時に保存し、もう一方が先に書き込んだ
        db.rollback()
        raise HTTPException(409, SAVE_CONFLICT_MESSAGE) from None
    sub_ids = save_sub_questions(db, question, payload, existing_subs)
    for blank in removed:
        if payload.preserve_removed:
            blank.archived = True
            continue
        # 消す空欄の図は CASCADE で行が消えるので、ファイルは commit のあとで消す
        mark_stale(
            db,
            db.scalars(select(BlankImage.image_path).where(BlankImage.blank_id == blank.blank_id)),
        )
        db.delete(blank)
    _save_blank_answers(db, question, assignments, sub_ids)
    _save_question_images(db, question, payload)
    remove_unlisted_sub_questions(db, payload, existing_subs)
    if commit_changes:
        commit(db)
        remove_unused_files(db)
    else:
        db.flush()
    return {**public_question(db, question), "restored": restored}


def apply_classification(db: Session, question: Question, payload: QuestionInput, sent: set[str]):
    """分類・形式・確認状態・迷った理由を、送られてきた項目だけ反映する。

    今の画面はこれらを送らないので、送られてこなければ今の値を残す（初期値に戻さない）。
    """
    # 確かめている途中で、組み合わせの合わない大分類と小分類が DB に書き込まれ（自動フラッシュ）、
    # 制約に引っかからないようにする
    with db.no_autoflush:
        _apply_classification(db, question, payload, sent)


def _apply_classification(db: Session, question: Question, payload: QuestionInput, sent: set[str]):
    for key in (
        "question_type",
        "classification_status",
        "classification_note",
        "exam_section",
        "source",
        "editor_state",
    ):
        if key in sent:
            setattr(question, key, getattr(payload, key))
    if "subfield_id" in sent:
        question.subfield_id = payload.subfield_id
    if question.subfield_id is None:
        return
    subfield = db.get(Subfield, question.subfield_id)
    if subfield is None or ("subfield_id" in sent and subfield.field_id != question.field_id):
        raise HTTPException(400, "小分類は、選んだ大分類に属するものを指定してください。")
    if subfield.field_id != question.field_id:
        # 今の画面で大分類だけを変えた。前の大分類の小分類は合わないので外し、分類を確認し直す
        question.subfield_id = None
        if "classification_status" not in sent:
            question.classification_status = "unchecked"


def save_sub_questions(
    db: Session, question: Question, payload: QuestionInput, existing: list[SubQuestion]
) -> dict[int, int]:
    """小問を番号で上書きし、{小問の番号: 小問ID} を返す。送られてこなければ今のまま。

    existing は使用中の小問だけ。取り込みの保存では、履歴から前の版の小問を ID で
    戻せるように、アーカイブ済みの小問もここで読む。
    """
    by_number = {s.number: s for s in existing}
    if payload.sub_questions is None:
        return {number: sub.sub_question_id for number, sub in by_number.items()}
    if payload.preserve_removed:
        archived = db.scalars(
            select(SubQuestion).where(
                SubQuestion.question_id == question.question_id,
                SubQuestion.archived.is_(True),
            )
        ).all()
        by_id = {s.sub_question_id: s for s in [*existing, *archived]}
        assigned = []
        for incoming in payload.sub_questions:
            sub = by_id.get(incoming.sub_question_id) if incoming.sub_question_id else None
            if incoming.sub_question_id and sub is None:
                raise HTTPException(
                    400, "小問の保存先が変わりました。編集内容を履歴に残して確認してください。"
                )
            assigned.append((incoming, sub))
        for sub in existing:
            sub.number = -sub.sub_question_id
            sub.archived = True
        db.flush()
        result = {}
        for incoming, sub in assigned:
            if sub is None:
                sub = SubQuestion(question_id=question.question_id)
                db.add(sub)
            sub.number, sub.text, sub.archived = incoming.number, incoming.text, False
            db.flush()
            result[incoming.number] = sub.sub_question_id
        return result
    for incoming in payload.sub_questions:
        sub = by_number.get(incoming.number)
        if sub is None:
            sub = SubQuestion(question_id=question.question_id, number=incoming.number)
            db.add(sub)
            by_number[incoming.number] = sub
        sub.text = incoming.text
    db.flush()
    return {number: sub.sub_question_id for number, sub in by_number.items()}


def _require_destinations_for_removed_sub_questions(
    payload: QuestionInput, existing: list[SubQuestion], assignments
) -> None:
    """所属空欄の移動先を明示せず、小問だけを消す保存を拒否する。

    旧画面は空欄の所属を送らないため、通常の編集では今の所属を保つ。一方で小問の
    一覧を送って削除する場合は、各空欄を残す小問へ移すか、小問なしへ外す指定が必要。
    """
    if payload.sub_questions is None:
        return
    keep = {sub.number for sub in payload.sub_questions}
    removed_ids = {sub.sub_question_id for sub in existing if sub.number not in keep}
    missing = sorted(
        blank.label
        for incoming, blank in assignments
        if blank is not None
        and blank.sub_question_id in removed_ids
        and "sub_question_number" not in incoming.model_fields_set
    )
    if missing:
        raise HTTPException(
            400,
            "小問を削除する前に、所属する空欄（"
            + "、".join(missing)
            + "）の移動先を指定してください。小問なしへ移す場合は null を指定できます。",
        )


def remove_unlisted_sub_questions(
    db: Session, payload: QuestionInput, existing: list[SubQuestion]
) -> None:
    """送られてきた一覧にない小問を消す。空欄が残っている小問は消さない（空欄まで消えるため）。"""
    if payload.sub_questions is None or payload.preserve_removed:
        return
    keep = {s.number for s in payload.sub_questions}
    for sub in existing:
        if sub.number in keep:
            continue
        if db.scalar(select(exists().where(Blank.sub_question_id == sub.sub_question_id))):
            raise HTTPException(
                400,
                f"小問（{sub.number}）には空欄が残っているため削除できません。"
                "空欄を別の小問へ移してから削除してください。",
            )
        db.delete(sub)


def delete_question(db: Session, question_id: int):
    question = target_question(db, question_id)
    db.add(
        QuestionRevision(
            question_id=question_id,
            operation="delete",
            snapshot=jsonable_encoder(public_question(db, question, editor=True)),
        )
    )
    question.deleted_at = datetime.now(UTC)
    commit(db)


def restore_question(db: Session, question_id: int):
    question = target_question(db, question_id, True)
    require_restorable(question.deleted_at)
    db.add(
        QuestionRevision(
            question_id=question_id,
            operation="restore",
            snapshot=jsonable_encoder(public_question(db, question, editor=True)),
        )
    )
    question.deleted_at = None
    commit(db)
    return {**public_question(db, question), "restored": True}


def question_listing(
    grade,
    year,
    field_id,
    has_explanation,
    deleted,
    subfield_id=None,
    classification_status=None,
    question_type=None,
    keyword=None,
    question_types=None,
    ids=None,
    no_field=False,
    no_subfield=False,
):
    statement = select(Question).where(
        Question.deleted_at.is_not(None) if deleted else Question.deleted_at.is_(None)
    )
    if keyword:
        statement = statement.where(Question.text.contains(keyword, autoescape=True))
    if question_types:
        statement = statement.where(Question.question_type.in_(question_types))
    if ids:
        statement = statement.where(Question.question_id.in_(ids))
    if no_field:
        statement = statement.where(Question.field_id.is_(None))
    if no_subfield:
        statement = statement.where(Question.subfield_id.is_(None))
    for column, value in [
        (Question.grade, grade),
        (Question.year, year),
        (Question.field_id, field_id),
        (Question.subfield_id, subfield_id),
        (Question.classification_status, classification_status),
        (Question.question_type, question_type),
    ]:
        if value is not None:
            statement = statement.where(column == value)
    if has_explanation is not None:
        # 解説なしは「1つでも未登録（テキスト解説も解説画像もない）の空欄がある問題」。
        missing = exists(
            select(Blank.blank_id).where(
                Blank.question_id == Question.question_id,
                Blank.archived.is_(False),
                ~or_(
                    exists(
                        select(Explanation.explanation_id).where(Explanation.blank_id == Blank.blank_id)
                    ),
                    exists(
                        select(BlankImage.blank_image_id).where(
                            BlankImage.blank_id == Blank.blank_id,
                            BlankImage.purpose == "explanation",
                        )
                    ),
                ),
            )
        )
        statement = statement.where(~missing if has_explanation else missing)
    return statement.order_by(
        Question.year.desc(), Question.grade, Question.number, Question.question_id
    )
