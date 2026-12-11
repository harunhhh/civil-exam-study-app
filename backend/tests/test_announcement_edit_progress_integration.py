"""小問配信・全体編集を、Cの最新完了記録による集計APIと結合して検証する。"""

from conftest import login_as
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from test_announcement_learning_progress import H, command, practice, progress, seed_notice

from app.models import (
    Announcement,
    AnnouncementLearningRun,
    AnnouncementRecipient,
    Blank,
    LearningSession,
    SubQuestion,
    User,
)


def setup_delivery(database_api):
    client, engine = database_api
    notice_id = seed_notice(client, engine)
    with Session(engine) as db:
        db.add_all(
            [
                SubQuestion(sub_question_id=101, question_id=1, number=1, text="小問1{{イ}}"),
                SubQuestion(sub_question_id=102, question_id=1, number=2, text="小問2{{ロ}}"),
            ]
        )
        db.flush()
        db.get(Blank, 1).sub_question_id = 101
        db.add(
            Blank(blank_id=3, question_id=1, sub_question_id=102, label="ロ", correct_answer="答3")
        )
        db.commit()
    return client, engine, notice_id


def finish_values(client, state, correct_ids):
    for _ in state["questions"]:
        question = state["questions"][state["index"]]
        answers = {
            str(blank["blank_id"]): f"答{blank['blank_id']}"
            if blank["blank_id"] in correct_ids
            else "誤答"
            for blank in question["blanks"]
        }
        state = command(client, state, "answer", answers=answers)
        state = command(client, state, "next")
    assert state["completed"]
    return state


def edit_selection(client, notice_id, sub_ids):
    row = next(
        item
        for item in client.get("/api/admin/announcements").json()["items"]
        if item["announcement_id"] == notice_id
    )
    response = client.put(
        f"/api/admin/announcements/{notice_id}",
        json={
            "title": "編集後のお知らせ",
            "content": "本文を更新\n2行目",
            "question_ids": [1],
            "question_selections": [{"question_id": 1, "sub_question_ids": sub_ids}],
            "version": row["version"],
        },
        headers=H,
    )
    assert response.status_code == 200, response.text
    return response.json()


def learner_row(data):
    return next(row for row in data["items"] if row["user_id"] == 2)


def test_edit_preserves_old_denominator_and_new_completion_uses_selected_subquestion(database_api):
    client, engine, notice = setup_delivery(database_api)
    login_as(client, "learner")
    old = finish_values(client, practice(client, notice), {1, 2})
    assert len(old["questions"]) == 3
    login_as(client)
    before = progress(client, notice)
    assert (before["target_count"], before["completed_count"], before["average_accuracy_rate"]) == (
        2,
        1,
        67,
    )
    assert (learner_row(before)["correct_count"], learner_row(before)["graded_count"]) == (2, 3)
    edited = edit_selection(client, notice, [102])
    after = progress(client, notice)
    assert learner_row(after) == learner_row(before)
    assert (after["target_count"], after["completed_count"], after["average_accuracy_rate"]) == (
        2,
        1,
        67,
    )

    login_as(client, "learner")
    # 変更前の完了記録を今回のリンク構成の完了チェックに流用しない。
    assert client.get(f"/api/announcements/{notice}/practice").status_code == 404
    assert (
        client.post(
            f"/api/announcements/{notice}/complete",
            json={
                "session_id": old["session_id"],
            },
            headers=H,
        ).status_code
        == 409
    )
    with Session(engine) as db:
        assert db.get(LearningSession, old["session_id"]).state["completed"] is True
    new = practice(client, notice)
    assert len(new["questions"]) == 1
    assert [b["blank_id"] for b in new["questions"][0]["blanks"]] == [3]
    new = command(client, new, "draft", answers={"3": "未提出"})
    login_as(client)
    assert learner_row(progress(client, notice)) == learner_row(before)
    login_as(client, "learner")
    new = finish_values(client, new, set())
    login_as(client)
    final = progress(client, notice)
    row = learner_row(final)
    assert (final["target_count"], final["completed_count"], final["average_accuracy_rate"]) == (
        2,
        1,
        0,
    )
    assert (row["correct_count"], row["graded_count"], row["accuracy_rate"]) == (0, 1, 0)
    assert row["latest_completed_run_id"] == new["session_id"]
    old_detail = client.get(
        f"/api/admin/announcements/{notice}/learning-runs/{old['session_id']}"
    ).json()
    assert (
        old_detail["correct_count"],
        old_detail["graded_count"],
        old_detail["accuracy_rate"],
    ) == (2, 3, 67)
    assert len(old_detail["units"]) == 3
    assert old_detail["units"][0]["question"]["text"] == "配信時の架空1{{イ}}"
    new_detail = client.get(
        f"/api/admin/announcements/{notice}/learning-runs/{new['session_id']}"
    ).json()
    assert (
        new_detail["correct_count"],
        new_detail["graded_count"],
        new_detail["accuracy_rate"],
    ) == (0, 1, 0)
    assert len(new_detail["units"]) == 1
    assert new_detail["units"][0]["question"]["sub_questions"][0]["number"] == 2
    # 競合による古い編集要求でも、最新のリンクと提出履歴を破壊しない。
    conflict = client.put(
        f"/api/admin/announcements/{notice}",
        json={
            "title": "競合",
            "content": "上書きしない",
            "question_ids": [2],
            "version": edited["version"] - 1,
        },
        headers=H,
    )
    assert conflict.status_code == 409
    assert learner_row(progress(client, notice)) == row
    with Session(engine) as db:
        runs = list(db.scalars(select(AnnouncementLearningRun)))
        assert {run.run_id for run in runs} == {old["session_id"], new["session_id"]}


def test_removing_links_preserves_history_and_published_recipients(database_api):
    client, _, notice = setup_delivery(database_api)
    login_as(client, "learner")
    old = finish_values(client, practice(client, notice), {1, 2, 3})
    login_as(client)
    before = progress(client, notice)
    current = next(
        item
        for item in client.get("/api/admin/announcements").json()["items"]
        if item["announcement_id"] == notice
    )
    changed = client.put(
        f"/api/admin/announcements/{notice}",
        json={
            "title": "リンクを解除",
            "content": "解答履歴は残す",
            "question_ids": [],
            "version": current["version"],
        },
        headers=H,
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["practice_available"] is False
    after = progress(client, notice)
    assert after == before
    assert (
        client.get(
            f"/api/admin/announcements/{notice}/learning-runs/{old['session_id']}"
        ).status_code
        == 200
    )
    login_as(client, "learner")
    assert client.post(f"/api/announcements/{notice}/practice", headers=H).status_code == 409
    assert client.get(f"/api/admin/announcements/{notice}/learning-progress").status_code == 403


def test_edit_does_not_backfill_recipients_of_untracked_legacy_delivery(database_api):
    client, engine, notice = setup_delivery(database_api)
    # 移行前に作成された、対象者の記録がない大問配信を再現する。
    with Session(engine) as db:
        db.get(Announcement, notice).learning_tracking_enabled = False
        db.execute(
            delete(AnnouncementRecipient).where(AnnouncementRecipient.announcement_id == notice)
        )
        db.commit()
    before = progress(client, notice)
    assert before["tracking_status"] == "not_tracked" and before["target_count"] is None
    edit_selection(client, notice, [102])
    after = progress(client, notice)
    assert after["tracking_status"] == "not_tracked"
    assert after["target_count"] is None and after["completed_count"] is None
    with Session(engine) as db:
        assert list(db.scalars(select(AnnouncementRecipient))) == []


def test_first_normal_link_captures_zero_recipients_once_without_recapturing_later(database_api):
    client, engine, _ = setup_delivery(database_api)
    message = client.post(
        "/api/admin/announcements",
        json={
            "title": "まだ問題のないお知らせ",
            "content": "後から問題を追加する",
        },
        headers=H,
    )
    assert message.status_code == 201, message.text
    notice = message.json()["announcement_id"]
    assert progress(client, notice)["tracking_status"] == "not_tracked"
    with Session(engine) as db:
        for user_id in (2, 4):
            db.get(User, user_id).is_studying = False
        db.commit()
    edit_selection(client, notice, [101])
    first = progress(client, notice)
    assert first["tracking_status"] == "tracked" and first["target_count"] == 0
    with Session(engine) as db:
        for user_id in (2, 4):
            db.get(User, user_id).is_studying = True
        db.commit()
    edit_selection(client, notice, [102])
    later = progress(client, notice)
    assert later["target_count"] == 0 and later["completed_count"] == 0


def test_edit_rejects_untrusted_origin_anonymous_and_missing_version_without_mutation(database_api):
    client, _, notice = setup_delivery(database_api)
    old = next(
        item
        for item in client.get("/api/admin/announcements").json()["items"]
        if item["announcement_id"] == notice
    )
    value = {
        "title": "保存してはいけない",
        "content": "未承認の更新",
        "question_ids": [1],
        "version": old["version"],
    }
    path = f"/api/admin/announcements/{notice}"
    for headers in ({}, {"Origin": "https://untrusted.example.com"}):
        assert client.put(path, json=value, headers=headers).status_code == 403
    assert (
        client.put(
            path, json={k: v for k, v in value.items() if k != "version"}, headers=H
        ).status_code
        == 422
    )
    kept = next(
        item
        for item in client.get("/api/admin/announcements").json()["items"]
        if item["announcement_id"] == notice
    )
    assert (kept["title"], kept["question_ids"], kept["version"]) == (
        old["title"],
        old["question_ids"],
        old["version"],
    )
    assert client.post("/api/auth/logout", headers=H).status_code in (200, 204)
    assert client.put(path, json=value, headers=H).status_code == 401
