"""本人の履歴検索：ページ全体の絞り込み・詳細認可・Cの採点結果との接続。"""

from datetime import UTC, datetime, timedelta

from conftest import login_as
from sqlalchemy.orm import Session
from test_experience_api import create_format, switch
from test_progress_period import seed

from app.models import AnswerLog, Blank, PeerReview, Question


def seed_history(engine):
    seed(engine)
    now = datetime.now(UTC)
    with Session(engine) as db:
        db.get(Question, 1).question_type = "short_answer"
        db.add(
            Question(
                question_id=2,
                grade=1,
                year=2020,
                number=2,
                text="古い年度の問題",
                question_type="short_answer",
            )
        )
        db.flush()
        db.add(Blank(blank_id=2, question_id=2, label="ロ", correct_answer="非公開の正答"))
        db.flush()
        for i in range(2, 16):
            db.add(
                AnswerLog(
                    answer_log_id=i,
                    user_id=2,
                    blank_id=1,
                    answer=f"答え{i}",
                    is_correct=False,
                    answered_at=now + timedelta(seconds=i),
                )
            )
        db.add(
            AnswerLog(
                answer_log_id=16,
                user_id=2,
                blank_id=2,
                answer="採点済みの答え",
                is_correct=True,
                answered_at=now - timedelta(days=100),
            )
        )
        db.add(
            AnswerLog(
                answer_log_id=17,
                user_id=2,
                blank_id=2,
                answer="未採点の答え",
                is_correct=None,
                answered_at=now,
            )
        )
        db.flush()
        db.add(
            PeerReview(
                answer_log_id=16,
                reviewer_user_id=1,
                is_correct=True,
                comment="具体的でよいです。\n次も続けましょう。",
                reviewed_at=now,
            )
        )
        db.commit()


def test_filters_apply_before_paging_and_keep_all_year_candidates(database_api):
    client, engine = database_api
    seed_history(engine)
    login_as(client, "learner")
    initial = client.get("/api/me/written-review").json()
    assert initial["total"] == 17 and len(initial["items"]) == 10
    assert initial["years"] == [2026, 2020]
    filtered = client.get(
        "/api/me/written-review?grade=1&year=2020&feedback=yes&result=correct"
    ).json()
    assert filtered["total"] == 1
    item = filtered["items"][0]
    assert item["answer_log_id"] == 16 and item["peer_comment"].startswith("具体的")
    assert "correct_answer" not in item and "explanation" not in item
    assert filtered["years"] == [2026, 2020]
    assert client.get("/api/me/written-review?result=pending").json()["total"] == 1
    assert client.get("/api/me/written-review?result=incorrect").json()["total"] == 14
    assert client.get("/api/me/written-review?feedback=no").json()["total"] == 16
    last = client.get("/api/me/written-review?page=999").json()
    assert last["page"] == 2 and len(last["items"]) == 7


def test_detail_is_owner_only_and_stage_specific(database_api):
    client, engine = database_api
    seed_history(engine)
    login_as(client, "learner")
    own = client.get("/api/me/written-review?answer_id=16").json()
    assert own["items"][0]["question_text"] == "古い年度の問題"
    first = client.get("/api/me/written-review?kind=first&answer_id=1").json()
    assert first["items"][0]["kind"] == "first"
    assert first["items"][0]["question_text"] == "架空一次"
    assert client.get("/api/me/written-review?kind=first&feedback=yes").json()["total"] == 0
    assert client.get("/api/me/written-review?answer_id=999").status_code == 404
    switch(client, "admin")
    assert client.get("/api/me/written-review?answer_id=16").status_code == 404
    assert client.get("/api/me/written-review?kind=first&answer_id=1").status_code == 404


def test_experience_filters_and_admin_feedback_roundtrip(database_api):
    client, _ = database_api
    login_as(client)
    form = create_format(client)
    switch(client, "learner")
    saved = client.post(
        "/api/me/experience-answers",
        json={
            "experience_format_id": form["experience_format_id"],
            "answers": ["架空工事", "対策"],
        },
        headers={"Origin": "http://testserver"},
    ).json()
    answer_id = saved["experience_answer_id"]
    assert client.get("/api/me/written-review?kind=experience&result=pending").json()["total"] == 0
    switch(client, "admin")
    assert (
        client.post(
            "/api/admin/learners/2/written-feedback",
            json={
                "experience_answer_id": answer_id,
                "is_correct": False,
                "comment": "説明を補足してください。",
            },
            headers={"Origin": "http://testserver"},
        ).status_code
        == 200
    )
    switch(client, "learner")
    response = client.get(
        "/api/me/written-review?kind=experience&feedback=yes&result=incorrect&grade=2"
    ).json()
    assert response["total"] == 1 and response["years"] == []
    assert response["items"][0]["peer_review"]["comment"] == "説明を補足してください。"
    assert client.get("/api/me/written-review?kind=experience&grade=1").json()["total"] == 0
    assert client.get("/api/me/written-review?kind=experience&year=2025").json()["total"] == 0


def test_invalid_filters_and_anonymous_access(database_api):
    client, _ = database_api
    assert client.get("/api/me/written-review").status_code == 401
    login_as(client, "learner")
    for query in ("grade=3", "kind=other", "feedback=other", "page=0", "answer_id=-1"):
        assert client.get(f"/api/me/written-review?{query}").status_code == 422
