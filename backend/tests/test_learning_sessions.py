"""架空問題で保存・再開・採点の一貫性と利用者分離を検証する。"""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from conftest import login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    AnswerLog,
    Blank,
    Choice,
    LearningSession,
    Question,
    QuestionImage,
    SubQuestion,
    User,
)
from app.schemas.learning_session import LearningCommand
from app.services.learning_sessions import update_learning

ORIGIN = {"Origin": "http://testserver"}
URL = "/api/me/learning-sessions"


def seed(engine, question_type="fill_in"):
    with Session(engine) as db:
        db.add_all(
            [
                Question(
                    question_id=1,
                    grade=2,
                    year=2025,
                    number=2,
                    text="架空前文",
                    question_type=question_type,
                ),
                Question(question_id=2, grade=1, year=2025, number=2, text="架空{{イ}}"),
            ]
        )
        db.flush()
        db.add_all(
            [
                SubQuestion(sub_question_id=1, question_id=1, number=1, text="架空{{イ}}"),
                SubQuestion(sub_question_id=2, question_id=1, number=2, text="架空{{ロ}}"),
            ]
        )
        db.flush()
        db.add_all(
            [
                Blank(
                    blank_id=1,
                    question_id=1,
                    sub_question_id=1,
                    label="イ",
                    correct_answer="秘密の正答",
                ),
                Blank(
                    blank_id=2,
                    question_id=1,
                    sub_question_id=2,
                    label="ロ",
                    correct_answer="別の正答",
                ),
                Blank(blank_id=3, question_id=2, label="イ", correct_answer="一級正答"),
                QuestionImage(question_id=1, image_path="images/common.png", sub_question_number=0),
                QuestionImage(question_id=1, image_path="images/sub2.png", sub_question_number=2),
            ]
        )
        db.commit()


def start(client, **options):
    result = client.post(
        URL,
        json={"grade": 2, "mode": "year", "year": 2025, "count": None, **options},
        headers=ORIGIN,
    )
    assert result.status_code == 200, result.text
    return result.json()


def command(state, action, **options):
    return {
        "version": state["version"],
        "operation_id": str(uuid4()),
        "index": state["index"],
        "action": action,
        **options,
    }


def update(client, state, action, **options):
    result = client.patch(
        f"{URL}/{state['session_id']}", json=command(state, action, **options), headers=ORIGIN
    )
    assert result.status_code == 200, result.text
    return result.json()


def history_count(engine):
    with Session(engine) as db:
        return db.scalar(select(func.count()).select_from(AnswerLog))


def test_draft_resume_preserves_units_images_order_and_relogin(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    state = start(client)
    assert client.get(f"{URL}/latest?grade=2").headers["cache-control"] == "private, no-store"
    assert len(state["questions"]) == 2
    assert [[b["blank_id"] for b in q["blanks"]] for q in state["questions"]] == [[1], [2]]
    assert [len(q["images"]) for q in state["questions"]] == [1, 2]
    assert "correct_answer" not in str(state) and "fingerprints" not in state
    state = update(client, state, "draft", answers={"1": "入力途中"})
    assert history_count(engine) == 0
    assert client.post("/api/auth/logout", headers=ORIGIN).status_code == 204
    login_as(client, "learner")
    assert client.get(f"{URL}/latest?grade=2").json() == state
    assert client.get(f"{URL}/latest?grade=1").json() is None


def test_answer_retry_is_idempotent_and_next_resumes_correct_score(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    state = start(client)
    payload = command(state, "answer", answers={"1": "秘密の正答"})
    path = f"{URL}/{state['session_id']}"
    graded = client.patch(path, json=payload, headers=ORIGIN)
    assert graded.status_code == 200, graded.text
    assert client.patch(path, json=payload, headers=ORIGIN).json() == graded.json()
    assert history_count(engine) == 1
    state = graded.json()
    assert state["score"] == {"correct": 1, "answered": 1}
    assert state["results"][0]["correct_answer"] == "秘密の正答"
    assert client.get(f"{URL}/latest?grade=2").json() == state
    state = update(client, state, "next")
    assert state["index"] == 1 and state["answers"] == {} and state["results"] is None
    # 後続操作があっても旧リクエストを再実行しない。
    assert client.patch(path, json=payload, headers=ORIGIN).status_code == 409
    assert history_count(engine) == 1
    state = update(client, state, "answer")
    assert state["score"] == {"correct": 1, "answered": 2}
    state = update(client, state, "next")
    assert state["completed"] is True
    assert client.get(f"{URL}/latest?grade=2").json() is None


def test_reveal_is_saved_without_history_and_judge_advances_once(database_api):
    client, engine = database_api
    seed(engine, "short_answer")
    login_as(client, "learner")
    state = start(client)
    state = update(client, state, "reveal", answers={"1": "自分の記述"})
    assert state["reference"] and state["results"] is None
    assert history_count(engine) == 0
    assert client.get(f"{URL}/latest?grade=2").json() == state
    payload = command(state, "judge", answers=state["answers"], self_judged=True)
    path = f"{URL}/{state['session_id']}"
    judged = client.patch(path, json=payload, headers=ORIGIN)
    assert judged.status_code == 200, judged.text
    assert judged.json()["index"] == 1
    assert judged.json()["score"] == {"correct": 1, "answered": 1}
    assert client.patch(path, json=payload, headers=ORIGIN).json() == judged.json()
    assert history_count(engine) == 1


def test_owner_grade_isolation_new_start_replaces_only_same_grade(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    old = start(client)
    first_grade = start(client, grade=1)
    new = start(client)
    assert new["session_id"] != old["session_id"]
    assert (
        client.patch(
            f"{URL}/{old['session_id']}", json=command(old, "draft"), headers=ORIGIN
        ).status_code
        == 404
    )
    assert client.get(f"{URL}/latest?grade=1").json() == first_grade
    login_as(client)
    assert client.get(f"{URL}/latest?grade=2").json() is None
    assert (
        client.patch(
            f"{URL}/{new['session_id']}", json=command(new, "answer"), headers=ORIGIN
        ).status_code
        == 404
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(LearningSession)) == 2
        db.delete(db.get(User, 2))
        db.commit()
        assert db.scalar(select(func.count()).select_from(LearningSession)) == 0


@pytest.mark.parametrize("change", ["deleted", "text", "answer", "archived", "version"])
def test_changed_questions_are_detected_and_skipped_without_history(database_api, change):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    state = start(client)
    with Session(engine) as db:
        if change == "deleted":
            db.get(Question, 1).deleted_at = datetime.now(UTC)
        elif change == "text":
            db.get(SubQuestion, 1).text = "別の問題"
        elif change == "answer":
            db.get(Blank, 1).correct_answer = "新しい正答"
        elif change == "archived":
            db.get(Blank, 1).archived = True
        else:
            db.get(Question, 1).version += 1
        db.commit()
    assert client.get(f"{URL}/latest?grade=2").json()["unavailable"] == [0, 1]
    path = f"{URL}/{state['session_id']}"
    assert client.patch(path, json=command(state, "answer"), headers=ORIGIN).status_code == 400
    state = update(client, state, "skip")
    assert state["index"] == 1
    state = update(client, state, "skip")
    assert state["completed"]
    assert history_count(engine) == 0


def test_wrong_version_phase_and_unit_cannot_forge_progress(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    state = start(client)
    path = f"{URL}/{state['session_id']}"
    for action, options, expected in [
        ("next", {}, 409),
        ("skip", {}, 400),
        ("answer", {"answers": {"2": "他の小問"}}, 400),
        ("answer", {"index": 1}, 409),
        ("answer", {"version": 999}, 409),
        ("reveal", {}, 400),
        ("judge", {"self_judged": True}, 400),
        ("draft", {"score": {"correct": 100}}, 422),
    ]:
        result = client.patch(path, json=command(state, action, **options), headers=ORIGIN)
        assert result.status_code == expected, result.text
    assert history_count(engine) == 0
    assert client.get(f"{URL}/latest?grade=2").json() == state
    saved = update(client, state, "draft", answers={"1": "保存"})
    assert client.patch(path, json=command(state, "answer"), headers=ORIGIN).status_code == 409
    assert client.get(f"{URL}/latest?grade=2").json() == saved


def test_self_judgment_requires_reveal_and_same_answers(database_api):
    client, engine = database_api
    seed(engine, "short_answer")
    login_as(client, "learner")
    state = start(client)
    path = f"{URL}/{state['session_id']}"
    assert (
        client.patch(
            path, json=command(state, "judge", self_judged=True), headers=ORIGIN
        ).status_code
        == 409
    )
    state = update(client, state, "reveal", answers={"1": "記述"})
    assert (
        client.patch(
            path,
            json=command(state, "judge", self_judged=True, answers={"1": "書き換え"}),
            headers=ORIGIN,
        ).status_code
        == 409
    )
    assert history_count(engine) == 0


def test_auth_origin_validation_and_count_probe_never_overwrites(database_api):
    client, engine = database_api
    seed(engine)
    assert client.get(f"{URL}/latest?grade=2").status_code == 401
    assert client.post(URL, json={"grade": 2, "mode": "random"}, headers=ORIGIN).status_code == 401
    login_as(client, "learner")
    assert client.post(URL, json={"grade": 2, "mode": "random"}).status_code == 403
    for options in [
        {"grade": 3},
        {"mode": "field"},
        {"mode": "year", "year": None},
        {"count": 0},
        {"count": 2501},
    ]:
        assert (
            client.post(
                URL, json={"grade": 2, "mode": "random", **options}, headers=ORIGIN
            ).status_code
            == 422
        )
    state = start(client)
    assert (
        client.patch(f"{URL}/{state['session_id']}", json=command(state, "answer")).status_code
        == 403
    )
    assert (
        client.post(
            "/api/quiz-sessions", json={"grade": 2, "count": 50}, headers=ORIGIN
        ).status_code
        == 200
    )
    assert client.get(f"{URL}/latest?grade=2").json() == state
    assert (
        client.post(
            URL, json={"grade": 2, "mode": "year", "year": 2099}, headers=ORIGIN
        ).status_code
        == 404
    )
    assert client.get(f"{URL}/latest?grade=2").json() == state


def test_rollback_after_grading_keeps_answer_and_progress_atomic(database_api, monkeypatch):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    state = start(client)
    import app.services.learning_sessions as service

    def fail_commit(db):
        db.flush()  # 履歴も実際にINSERTした後の失敗
        raise RuntimeError("架空の確定失敗")

    monkeypatch.setattr(service, "commit", fail_commit)
    with pytest.raises(RuntimeError, match="確定失敗"):
        client.patch(f"{URL}/{state['session_id']}", json=command(state, "answer"), headers=ORIGIN)
    assert history_count(engine) == 0
    assert client.get(f"{URL}/latest?grade=2").json() == state


def test_simultaneous_stale_orm_state_is_rejected_before_grading(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    state = start(client)
    with Session(engine) as stale_db:
        stale_record = stale_db.get(LearningSession, state["session_id"])
        assert stale_record.version == state["version"]
        update(client, state, "draft", answers={"1": "別タブ"})
        from fastapi import HTTPException

        with pytest.raises(HTTPException) as exc:
            update_learning(
                stale_db,
                2,
                state["session_id"],
                LearningCommand.model_validate(command(state, "answer")),
            )
        assert exc.value.status_code == 409
    assert history_count(engine) == 0


def test_choice_unit_in_short_answer_question_is_auto_graded(database_api):
    client, engine = database_api
    seed(engine, "short_answer")
    # 小問1の空欄に choices を持たせる
    with Session(engine) as db:
        db.add(Choice(blank_id=1, text="秘密の正答"))
        db.add(Choice(blank_id=1, text="ダミー選択肢"))
        db.commit()

    login_as(client, "learner")
    state = start(client)
    # 選択肢があるため、自己採点 (reveal / judge) ではなく answer で直接採点される
    payload = command(state, "answer", answers={"1": "秘密の正答"})
    path = f"{URL}/{state['session_id']}"
    graded = client.patch(path, json=payload, headers=ORIGIN)
    assert graded.status_code == 200, graded.text
    res = graded.json()
    assert res["results"][0]["is_correct"] is True
    assert res["score"] == {"correct": 1, "answered": 1}


def test_latest_returns_last_saved_time_for_resume_dialog(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    state = start(client)
    assert state["updated_at"]
    saved = update(client, state, "draft", answers={"1": "途中"})
    latest = client.get(f"{URL}/latest?grade=2").json()
    assert latest["updated_at"] == saved["updated_at"]
    assert latest["updated_at"] >= state["updated_at"]
