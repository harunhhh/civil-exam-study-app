"""架空SQLiteで対象者固定・完了と回答の保存・権限を検証。"""

from datetime import UTC, datetime
from uuid import uuid4

from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Announcement,
    AnnouncementLearningRun,
    AnnouncementRecipient,
    Blank,
    Question,
    User,
)

H = {"Origin": "http://testserver"}


def seed_notice(client, engine):
    with Session(engine) as db:
        password = db.get(User, 2).password_hash
        for uid, active, deleted in [(3, False, False), (4, True, False), (5, True, True)]:
            db.add(
                User(
                    user_id=uid,
                    login_id=f"fixture{uid}@example.com",
                    name=f"架空{uid}",
                    role="learner",
                    password_hash=password,
                    is_studying=active,
                    deleted_at=datetime.now(UTC) if deleted else None,
                )
            )
        db.add_all(
            [
                Question(
                    question_id=i, grade=2, year=2026, number=i, text=f"配信時の架空{i}{{{{イ}}}}"
                )
                for i in [1, 2]
            ]
        )
        db.flush()
        db.add_all(
            [Blank(blank_id=i, question_id=i, label="イ", correct_answer=f"答{i}") for i in [1, 2]]
        )
        db.commit()
    login_as(client)
    result = client.post(
        "/api/admin/announcements",
        json={
            "title": "架空のお知らせ",
            "content": "全部解く",
            "target_audience": "learners",
            "question_ids": [1, 2],
        },
        headers=H,
    )
    assert result.status_code == 201, result.text
    return result.json()["announcement_id"]


def progress(client, notice, **params):
    result = client.get(f"/api/admin/announcements/{notice}/learning-progress", params=params)
    assert result.status_code == 200, result.text
    assert result.headers["cache-control"] == "private, no-store"
    return result.json()


def command(client, state, action, **kwargs):
    payload = {
        "version": state["version"],
        "operation_id": str(uuid4()),
        "index": state["index"],
        "action": action,
        **kwargs,
    }
    url = f"/api/me/learning-sessions/{state['session_id']}"
    result = client.patch(url, json=payload, headers=H)
    assert result.status_code == 200, result.text
    # Every valid command is idempotent, including the final transition.
    repeated = client.patch(url, json=payload, headers=H)
    assert repeated.status_code == 200 and repeated.json() == result.json()
    return result.json()


def practice(client, notice):
    result = client.post(f"/api/announcements/{notice}/practice", headers=H)
    assert result.status_code == 200, result.text
    return result.json()


def finish(client, state):
    for _ in state["questions"]:
        q = state["questions"][state["index"]]
        state = command(
            client,
            state,
            "answer",
            answers={str(b["blank_id"]): f"答{q['question_id']}" for b in q["blanks"]},
        )
        state = command(client, state, "next")
    assert state["completed"]
    return state


def test_recipients_fixed_at_delivery_and_physical_deletion_preserves_denominator(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    data = progress(client, notice)
    assert (data["target_count"], data["completed_count"]) == (2, 0)
    assert {row["user_id"] for row in data["items"]} == {2, 4}
    with Session(engine) as db:
        db.get(User, 2).is_studying = False
        db.get(User, 3).is_studying = True
        db.get(User, 4).deleted_at = datetime.now(UTC)
        db.commit()
    assert progress(client, notice)["target_count"] == 2
    with Session(engine) as db:
        db.delete(db.get(User, 4))
        db.commit()
    data = progress(client, notice)
    assert data["target_count"] == 2
    assert any(r["user_id"] is None and r["name"] == "削除済みの利用者" for r in data["items"])


def test_manual_checks_normal_practice_and_unfinished_runs_do_not_count(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    login_as(client, "learner")
    assert (
        client.put(
            f"/api/announcements/{notice}/check", json={"checked": True}, headers=H
        ).status_code
        == 200
    )
    normal = client.post(
        "/api/me/learning-sessions", json={"grade": 2, "mode": "random", "count": None}, headers=H
    )
    assert normal.status_code == 200, normal.text
    finish(client, normal.json())
    state = practice(client, notice)
    command(client, state, "draft", answers={"1": "途中"})
    login_as(client)
    data = progress(client, notice)
    assert data["completed_count"] == 0 and data["items"][0]["status"] == "in_progress"
    assert (
        client.get(
            f"/api/admin/announcements/{notice}/learning-runs/{state['session_id']}"
        ).status_code
        == 404
    )


def test_completion_persists_all_answers_independently_of_checks_and_latest_session(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    login_as(client, "learner")
    state = finish(client, practice(client, notice))
    run = state["session_id"]
    # No /complete callback needed to count an actual submitted run.
    assert (
        client.put(
            f"/api/announcements/{notice}/check", json={"checked": False}, headers=H
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/me/learning-sessions",
            json={"grade": 2, "mode": "random", "count": None},
            headers=H,
        ).status_code
        == 200
    )
    with Session(engine) as db:
        db.get(Question, 1).text = "変更後"
        db.get(Blank, 1).correct_answer = "後の正答"
        db.commit()
    login_as(client)
    assert progress(client, notice)["completed_count"] == 1
    result = client.get(f"/api/admin/announcements/{notice}/learning-runs/{run}")
    assert result.status_code == 200, result.text
    assert result.headers["cache-control"] == "private, no-store"
    units = result.json()["units"]
    assert len(units) == 2 and units[0]["question"]["text"] == "配信時の架空1{{イ}}"
    assert units[0]["answers"] == {"1": "答1"} and units[1]["answers"] == {"2": "答2"}
    assert units[0]["results"][0]["correct_answer"] == "答1"


def test_multiple_runs_count_once_and_show_latest_completed_run(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    login_as(client, "learner")
    first = finish(client, practice(client, notice))
    second = finish(client, practice(client, notice))
    login_as(client)
    data = progress(client, notice)
    assert data["completed_count"] == 1
    assert data["items"][0]["latest_completed_run_id"] == second["session_id"]
    assert first["session_id"] != second["session_id"]
    assert (
        client.get(
            f"/api/admin/announcements/{notice}/learning-runs/{first['session_id']}"
        ).status_code
        == 200
    )


def test_skipped_changed_questions_do_not_count_as_completed(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    login_as(client, "learner")
    state = practice(client, notice)
    with Session(engine) as db:
        db.get(Question, 1).version += 1
        db.commit()
    state = command(client, state, "skip")
    q = state["questions"][state["index"]]
    state = command(
        client,
        state,
        "answer",
        answers={str(b["blank_id"]): f"答{q['question_id']}" for b in q["blanks"]},
    )
    state = command(client, state, "next")
    assert state["completed"]
    login_as(client)
    assert progress(client, notice)["completed_count"] == 0


def test_permissions_run_notice_binding_legacy_zero_paging_and_soft_delete(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    login_as(client, "learner")
    state = finish(client, practice(client, notice))
    run = state["session_id"]
    assert client.get(f"/api/admin/announcements/{notice}/learning-progress").status_code == 403
    assert client.get(f"/api/admin/announcements/{notice}/learning-runs/{run}").status_code == 403
    login_as(client)
    page = progress(client, notice, page=2, per_page=1)
    assert len(page["items"]) == 1 and page["target_count"] == 2 and page["completed_count"] == 1
    with Session(engine) as db:
        old = Announcement(
            title="旧", content="旧", created_at=datetime.now(UTC), learning_tracking_enabled=False
        )
        zero = Announcement(
            title="0人",
            content="架空",
            created_at=datetime.now(UTC),
            learning_tracking_enabled=True,
            published_at=datetime.now(UTC),
        )
        db.add_all([old, zero])
        db.commit()
        old_id = old.announcement_id
        zero_id = zero.announcement_id
    assert progress(client, old_id)["target_count"] is None
    assert progress(client, zero_id)["target_count"] == 0
    assert client.get(f"/api/admin/announcements/{old_id}/learning-runs/{run}").status_code == 404
    assert client.get("/api/admin/announcements/99999/learning-progress").status_code == 404
    assert (
        client.get(f"/api/admin/announcements/{notice}/learning-progress?per_page=101").status_code
        == 422
    )
    assert client.delete(f"/api/admin/announcements/{notice}", headers=H).status_code == 204
    with Session(engine) as db:
        assert (
            db.scalar(
                select(AnnouncementRecipient).where(AnnouncementRecipient.announcement_id == notice)
            )
            is not None
        )
        assert db.get(AnnouncementLearningRun, run) is not None


def test_admin_can_answer_link_without_counting_as_a_recipient(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    with Session(engine) as db:
        db.get(Announcement, notice).target_audience = "all"
        db.commit()
    before = progress(client, notice)
    state = practice(client, notice)
    assert client.get(f"/api/announcements/{notice}/practice").status_code == 200
    finish(client, state)
    done = client.post(
        f"/api/announcements/{notice}/complete", json={"session_id": state["session_id"]}, headers=H
    )
    assert done.status_code == 200, done.text
    assert done.json() == {"checked": False}
    after = progress(client, notice)
    assert after["completed_count"] == before["completed_count"] == 0
    assert after["target_count"] == before["target_count"]


def test_user_accuracy_rate_and_average_accuracy_rate_calculation(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    # Learner 2 answers 1 correct (答1) and 1 wrong (誤答) -> 50% (1/2)
    login_as(client, "learner")
    state = practice(client, notice)
    q1 = state["questions"][state["index"]]
    state = command(
        client,
        state,
        "answer",
        answers={str(b["blank_id"]): f"答{q1['question_id']}" for b in q1["blanks"]},
    )
    state = command(client, state, "next")
    q2 = state["questions"][state["index"]]
    state = command(
        client,
        state,
        "answer",
        answers={str(b["blank_id"]): "誤答" for b in q2["blanks"]},
    )
    state = command(client, state, "next")
    assert state["completed"]

    login_as(client)
    data = progress(client, notice)
    assert data["average_accuracy_rate"] == 50
    row_u2 = next(r for r in data["items"] if r["user_id"] == 2)
    row_u4 = next(r for r in data["items"] if r["user_id"] == 4)
    assert row_u2["correct_count"] == 1
    assert row_u2["graded_count"] == 2
    assert row_u2["accuracy_rate"] == 50
    assert row_u4["correct_count"] is None
    assert row_u4["graded_count"] is None
    assert row_u4["accuracy_rate"] is None

    run_detail = client.get(
        f"/api/admin/announcements/{notice}/learning-runs/{state['session_id']}"
    ).json()
    assert run_detail["correct_count"] == 1
    assert run_detail["graded_count"] == 2
    assert run_detail["accuracy_rate"] == 50


def test_batch_progress_matches_each_notice_and_marks_missing(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)
    single = progress(client, notice, per_page=10)
    result = client.get(
        "/api/admin/announcements/learning-progress",
        params={"ids": [notice, notice, 999999], "per_page": 10},
    )
    assert result.status_code == 200, result.text
    assert result.headers["Cache-Control"] == "private, no-store"
    # 同じお知らせは 1 つにまとめ、中身は 1 件ずつの API と同じ。見つからないお知らせは null
    assert result.json()["items"] == {str(notice): single, "999999": None}
    assert (
        client.get("/api/admin/announcements/learning-progress", params={"ids": [0]}).status_code
        == 422
    )
    login_as(client, "learner")
    assert (
        client.get(
            "/api/admin/announcements/learning-progress", params={"ids": [notice]}
        ).status_code
        == 403
    )
