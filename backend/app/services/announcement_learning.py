"""配信時の対象者と、サーバーで確定したリンク学習だけを集計する。"""

from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select

from app.models import (
    Announcement,
    AnnouncementLearningRun,
    AnnouncementRecipient,
    AnnouncementReviewer,
    User,
)
from app.services.database import commit, paginate, utc


def capture_recipients(db, announcement, now):
    if not announcement.learning_tracking_enabled:
        return
    users = db.scalars(
        select(User).where(
            User.role == "learner", User.deleted_at.is_(None), User.is_studying.is_(True)
        )
    )
    db.add_all(
        [
            AnnouncementRecipient(
                announcement_id=announcement.announcement_id,
                user_id=user.user_id,
                name=user.name,
                captured_at=now,
            )
            for user in users
        ]
    )


def missing_recipients(db, notice_id):
    """今は学習中なのに、配信時の対象者に入っていない学習者。"""
    received = select(AnnouncementRecipient.user_id).where(
        AnnouncementRecipient.announcement_id == notice_id,
        AnnouncementRecipient.user_id.is_not(None),
    )
    return list(
        db.scalars(
            select(User)
            .where(
                User.role == "learner",
                User.deleted_at.is_(None),
                User.is_studying.is_(True),
                User.user_id.not_in(received),
            )
            .order_by(User.user_id)
        )
    )


def add_current_recipients(db, notice_id):
    """あとから学習中になった人にも送る。対象者に足した人数を返す（集計の対象にも入る）。"""
    from app.services.announcement_delivery import publish_due

    publish_due(db, notice_id=notice_id)
    notice = db.get(Announcement, notice_id)
    if notice is None or notice.deleted_at is not None:
        raise HTTPException(404, "お知らせが見つかりません。")
    if not notice.learning_tracking_enabled or notice.published_at is None:
        raise HTTPException(409, "問題をリンクした公開中のお知らせだけ、対象者を追加できます。")
    if notice.expires_at is not None and utc(notice.expires_at) <= datetime.now(UTC):
        raise HTTPException(409, "表示終了したお知らせには追加できません。")

    now = datetime.now(UTC)
    users = missing_recipients(db, notice_id)
    configured = set(
        db.scalars(
            select(AnnouncementReviewer.examinee_user_id).where(
                AnnouncementReviewer.announcement_id == notice_id
            )
        )
    )
    if configured:
        db.add_all(
            [
                AnnouncementReviewer(
                    announcement_id=notice_id,
                    examinee_user_id=user.user_id,
                    reviewer_user_id=None,
                    assigned_at=now,
                )
                for user in users
                if user.user_id not in configured
            ]
        )
    db.add_all(
        [
            AnnouncementRecipient(
                announcement_id=notice_id,
                user_id=user.user_id,
                name=user.name,
                captured_at=now,
            )
            for user in users
        ]
    )
    commit(db)
    return {"added_count": len(users)}


def begin_linked_run(db, notice_id, session_id, user_id, now):
    recipient = db.scalar(
        select(AnnouncementRecipient).where(
            AnnouncementRecipient.announcement_id == notice_id,
            AnnouncementRecipient.user_id == user_id,
        )
    )
    if recipient:
        db.add(
            AnnouncementLearningRun(
                run_id=session_id,
                recipient_id=recipient.recipient_id,
                started_at=now,
                completed_at=None,
                answers={},
            )
        )


def capture_linked_answer(db, record, question, answers, results, index, log_ids=None):
    run = db.get(AnnouncementLearningRun, record.session_id)
    if run is None:
        return
    # JSONは新しいdictへ置換して変更を確実に検知させる。採点と同じトランザクション。
    run.answers = {
        **run.answers,
        str(index): {
            "question": question.model_dump(mode="json"),
            **({"answer_log_ids": log_ids} if log_ids else {}),
            "answers": {str(key): value for key, value in answers.items()},
            "results": [result.model_dump(mode="json") for result in results],
        },
    }


def finish_linked_run(db, record, state):
    if not state.completed:
        return
    run = db.get(AnnouncementLearningRun, record.session_id)
    if run is None or run.completed_at is not None:
        return
    # 変更された問題をスキップした場合は全問提出として数えない。
    if all(
        str(index) in run.answers
        and len(run.answers[str(index)]["results"]) == len(question.blanks)
        and question.blanks
        for index, question in enumerate(state.questions)
    ):
        run.completed_at = datetime.now(UTC)


def summarize_run_answers(answers):
    if not answers or not isinstance(answers, dict):
        return {
            "correct_count": 0,
            "graded_count": 0,
            "ungraded_count": 0,
            "accuracy_rate": None,
        }
    correct_count = 0
    graded_count = 0
    ungraded_count = 0
    for key in sorted(answers, key=lambda k: int(k) if str(k).isdigit() else 0):
        unit = answers.get(key) or {}
        for result in unit.get("results") or []:
            verdict = result.get("is_correct")
            if verdict is True:
                correct_count += 1
                graded_count += 1
            elif verdict is False:
                graded_count += 1
            else:
                ungraded_count += 1
    return {
        "correct_count": correct_count,
        "graded_count": graded_count,
        "ungraded_count": ungraded_count,
        "accuracy_rate": round(correct_count * 100 / graded_count) if graded_count > 0 else None,
    }


def progress(db, notice_id, page, per_page):
    from app.services.announcement_delivery import publish_due

    publish_due(db, notice_id=notice_id)
    notice = db.get(Announcement, notice_id)
    if notice is None:
        raise HTTPException(404, "お知らせが見つかりません。")
    if notice.learning_tracking_enabled and notice.published_at is None:
        return {
            "tracking_status": "not_published"
            if notice.deleted_at is not None
            or (notice.expires_at and utc(notice.expires_at) <= datetime.now(UTC))
            else "scheduled",
            "target_count": None,
            "completed_count": None,
            "average_accuracy_rate": None,
            "items": [],
            "total": 0,
            "page": page,
            "per_page": per_page,
        }
    if not notice.learning_tracking_enabled:
        return {
            "tracking_status": "not_tracked",
            "target_count": None,
            "completed_count": None,
            "average_accuracy_rate": None,
            "items": [],
            "total": 0,
            "page": page,
            "per_page": per_page,
        }
    statement = (
        select(AnnouncementRecipient)
        .where(AnnouncementRecipient.announcement_id == notice_id)
        .order_by(AnnouncementRecipient.recipient_id)
    )
    rows = paginate(db, statement, page, per_page, lambda row: row)
    ids = [row.recipient_id for row in rows["items"]]
    runs = (
        list(
            db.execute(
                select(
                    AnnouncementLearningRun.run_id,
                    AnnouncementLearningRun.recipient_id,
                    AnnouncementLearningRun.started_at,
                    AnnouncementLearningRun.completed_at,
                    AnnouncementLearningRun.answers,
                )
                .where(AnnouncementLearningRun.recipient_id.in_(ids))
                .order_by(AnnouncementLearningRun.started_at.desc(), AnnouncementLearningRun.run_id)
            )
        )
        if ids
        else []
    )
    by_recipient = {}
    for run in runs:
        by_recipient.setdefault(run.recipient_id, []).append(run)
    all_completed = list(
        db.execute(
            select(
                AnnouncementLearningRun.recipient_id,
                AnnouncementLearningRun.run_id,
                AnnouncementLearningRun.completed_at,
                AnnouncementLearningRun.answers,
            )
            .join(AnnouncementRecipient)
            .where(
                AnnouncementRecipient.announcement_id == notice_id,
                AnnouncementLearningRun.completed_at.is_not(None),
            )
        )
    )
    latest_completed_all = {}
    for run in all_completed:
        prev = latest_completed_all.get(run.recipient_id)
        if prev is None or (utc(run.completed_at), run.run_id) > (
            utc(prev.completed_at),
            prev.run_id,
        ):
            latest_completed_all[run.recipient_id] = run
    completed = len(latest_completed_all)
    completed_rates = [
        summary["accuracy_rate"]
        for run in latest_completed_all.values()
        for summary in (summarize_run_answers(run.answers),)
        if summary["accuracy_rate"] is not None
    ]
    average_accuracy_rate = (
        round(sum(completed_rates) / len(completed_rates)) if completed_rates else None
    )
    items = []
    for row in rows["items"]:
        recipient_runs = by_recipient.get(row.recipient_id, [])
        completed_runs = [run for run in recipient_runs if run.completed_at is not None]
        latest = max(
            completed_runs, key=lambda run: (utc(run.completed_at), run.run_id), default=None
        )
        target_run = latest or (recipient_runs[0] if recipient_runs else None)
        summary = summarize_run_answers(target_run.answers if target_run else None)
        items.append(
            {
                "recipient_id": row.recipient_id,
                "user_id": row.user_id,
                "name": row.name if row.user_id is not None else "削除済みの利用者",
                "status": "completed"
                if latest
                else "in_progress"
                if recipient_runs
                else "not_started",
                "completed_at": utc(latest.completed_at) if latest else None,
                "latest_completed_run_id": latest.run_id if latest else None,
                "correct_count": summary["correct_count"] if target_run else None,
                "graded_count": summary["graded_count"] if target_run else None,
                "ungraded_count": summary["ungraded_count"] if target_run else 0,
                "accuracy_rate": summary["accuracy_rate"] if target_run else None,
            }
        )
    return {
        **rows,
        "items": items,
        "tracking_status": "tracked",
        "target_count": rows["total"],
        "completed_count": completed,
        "average_accuracy_rate": average_accuracy_rate,
        # あとから学習中になり、まだ対象者に入っていない人数（「今の学習中の人にも送る」用）
        "missing_count": len(missing_recipients(db, notice_id)),
    }


def submitted_answers(db, notice_id, run_id):
    run = db.get(AnnouncementLearningRun, run_id)
    recipient = db.get(AnnouncementRecipient, run.recipient_id) if run else None
    if (
        not run
        or not recipient
        or recipient.announcement_id != notice_id
        or run.completed_at is None
    ):
        raise HTTPException(404, "完了したリンク学習が見つかりません。")
    summary = summarize_run_answers(run.answers)
    return {
        "run_id": run.run_id,
        "name": recipient.name if recipient.user_id is not None else "削除済みの利用者",
        "completed_at": utc(run.completed_at),
        "units": [run.answers[key] for key in sorted(run.answers, key=int)],
        **summary,
    }
