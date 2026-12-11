"""本人通知タブが利用するCの完了・確認APIを架空データで結合検証する。"""

from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_admin_answer_text import add_short_answer
from test_quiz_database import add_dummy_questions

from app.models import AnswerLog, User

H = {"Origin": "http://testserver"}
ROOT = "/api/peer-reviews/feedback-deliveries"


def fixture(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    add_short_answer(engine)
    with Session(engine) as db:
        db.add(
            User(
                user_id=4,
                login_id="other@example.com",
                name="別の学習者",
                role="learner",
                password_hash=db.get(User, 2).password_hash,
            )
        )
        db.commit()
    login_as(client, "learner")
    response = client.post(
        "/api/answers",
        json={
            "question_id": 3,
            "answers": [
                {"blank_id": 3, "answer": "本人の日本語解答\n2行目", "self_judged": False},
            ],
        },
        headers=H,
    )
    assert response.status_code == 200, response.text
    with Session(engine) as db:
        log_id = db.scalar(select(AnswerLog.answer_log_id).where(AnswerLog.user_id == 2))
    return client, engine, log_id


def seen_payload(detail):
    return {
        "items": [
            {
                "kind": row["feedback_kind"],
                "id": row["feedback_id"],
                "expected_reviewed_at": row["reviewed_at"],
            }
            for row in detail
        ]
    }


def test_notice_feedback_only_committed_owner_results_and_regrade_becomes_unread(database_api):
    client, _, log_id = fixture(database_api)
    assert client.get(ROOT).json()["items"] == []
    login_as(client)
    # 保存に失敗した採点を「完了通知」にしてはいけない。
    invalid = client.post(
        "/api/admin/learners/2/written-feedback",
        json={
            "answer_log_id": 99999,
            "is_correct": True,
            "comment": "未保存の採点",
        },
        headers=H,
    )
    assert invalid.status_code == 404
    login_as(client, "learner")
    assert client.get(ROOT).json()["unread_count"] == 0
    login_as(client)
    saved = client.post(
        "/api/admin/learners/2/written-feedback",
        json={
            "answer_log_id": log_id,
            "is_correct": True,
            "comment": "確定済みの本人用コメント",
        },
        headers=H,
    )
    assert saved.status_code == 200, saved.text
    login_as(client, "learner")
    listing = client.get(ROOT).json()
    assert listing["total"] == listing["unread_count"] == 1
    delivery = listing["items"][0]
    path = ROOT + "/" + delivery["delivery_id"]
    detail = client.get(path).json()["items"]
    assert detail[0]["learner_answer"] == "本人の日本語解答\n2行目"
    assert detail[0]["comment"] == "確定済みの本人用コメント"
    assert detail[0]["is_correct"] is True
    payload = seen_payload(detail)
    # 本人以外は一覧・詳細・確認APIのすべてで参照できない。
    login_as(client, "other")
    assert client.get(ROOT).json()["items"] == []
    assert client.get(path).status_code == 404
    assert client.post(path + "/seen", json=payload, headers=H).status_code == 404
    login_as(client, "learner")
    for _ in range(2):
        assert client.post(path + "/seen", json=payload, headers=H).status_code == 200
    assert client.get(ROOT).json()["unread_count"] == 0
    assert client.get(ROOT + "?unread_only=true").json()["items"] == []
    # Cの再採点記録をそのまま利用する。旧通知で新しい採点を既読にできない。
    login_as(client)
    updated = client.post(
        "/api/admin/learners/2/written-feedback",
        json={
            "answer_log_id": log_id,
            "is_correct": False,
            "comment": "再採点のコメント",
            "expected_reviewed_at": saved.json()["reviewed_at"],
        },
        headers=H,
    )
    assert updated.status_code == 200, updated.text
    login_as(client, "learner")
    again = client.get(ROOT).json()
    assert again["total"] == again["unread_count"] == 1
    assert again["items"][0]["delivery_id"] != delivery["delivery_id"]
    assert client.post(path + "/seen", json=payload, headers=H).status_code == 404
    new_detail = client.get(ROOT + "/" + again["items"][0]["delivery_id"]).json()["items"]
    assert new_detail[0]["comment"] == "再採点のコメント" and new_detail[0]["is_correct"] is False
    assert client.post("/api/auth/logout", headers=H).status_code in (200, 204)
    assert client.get(ROOT).status_code == 401
