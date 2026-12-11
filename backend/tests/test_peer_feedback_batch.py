"""まとめて送信・本人通知・確認と再採点の競合を架空DBで確認する。"""

from conftest import (
    FEEDBACK_DELIVERIES,
    confirm_delivery,
    confirm_feedback_of,
    feedback_counts,
    own_feedback,
)
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_mock_exam_reviewers import switch
from test_peer_reviews import seed_peer_review_test_data

from app.models import AnswerLog, PeerReview

HEADERS = {"Origin": "http://testserver"}


def setup(database_api):
    client, engine = database_api
    seed_peer_review_test_data(engine)
    switch(client, "reviewer")
    return client, engine


def payload():
    return {
        "reviews": [
            {
                "answer_log_id": 101,
                "mock_exam_id": 1,
                "is_correct": True,
                "comment": "用語が正確です。",
                "check_version": True,
            },
            {
                "experience_answer_id": 201,
                "mock_exam_id": 1,
                "is_correct": False,
                "comment": "具体的な対策を追記してください。",
                "check_version": True,
            },
        ]
    }


def test_batch_is_atomic_and_nothing_is_sent_on_partial_failure(database_api):
    client, engine = setup(database_api)
    body = payload()
    body["reviews"][1] = {"answer_log_id": 102, "mock_exam_id": 1, "is_correct": True}
    response = client.post("/api/peer-reviews/batch", json=body, headers=HEADERS)
    assert response.status_code == 400, response.text
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(PeerReview)) == 0
        assert db.get(AnswerLog, 101).is_correct is None
    switch(client, "learner")
    assert feedback_counts(client) == {"total": 0, "unread_count": 0}


def test_feedback_only_reaches_answer_owner_and_duplicate_send_does_not_notify_again(database_api):
    client, _ = setup(database_api)
    body = payload()
    sent = client.post("/api/peer-reviews/batch", json=body, headers=HEADERS)
    assert sent.status_code == 200, sent.text
    assert sent.json()["sent_count"] == 2
    switch(client, "learner")
    assert feedback_counts(client) == {"total": 2, "unread_count": 2}
    feedback = own_feedback(client)
    assert len(feedback) == 2
    short = next(row for row in feedback if isinstance(row["learner_answer"], str))
    assert short["comment"] == "用語が正確です。" and short["is_correct"] is True
    assert short["learner_answer"] == "品質規定方式で密度を管理する。"
    assert next(row for row in feedback if isinstance(row["learner_answer"], list))[
        "learner_answer"
    ][1]["answer"]
    # まとめて送った2件は1回の送信として、まとめて確認する
    assert short["delivery_id"] == feedback[0]["delivery_id"] == feedback[1]["delivery_id"]
    assert confirm_feedback_of(client, short).status_code == 200
    assert feedback_counts(client)["unread_count"] == 0
    assert client.get(f"{FEEDBACK_DELIVERIES}?unread_only=true").json()["total"] == 0
    switch(client, "reviewer")
    assert feedback_counts(client)["total"] == 0
    assert confirm_delivery(client, short["delivery_id"], feedback).status_code == 404
    duplicate = client.post("/api/peer-reviews/batch", json=body, headers=HEADERS)
    assert duplicate.status_code == 200, duplicate.text
    switch(client, "learner")
    assert feedback_counts(client)["unread_count"] == 0


def test_regrade_notifies_again_and_stale_confirmation_cannot_hide_new_feedback(database_api):
    client, engine = setup(database_api)
    sent = client.post("/api/peer-reviews/batch", json=payload(), headers=HEADERS).json()
    old = sent["items"][0]
    switch(client, "learner")
    before = own_feedback(client)
    delivery = before[0]["delivery_id"]
    assert confirm_delivery(client, delivery, before).status_code == 200
    switch(client, "reviewer")
    changed = {
        **payload()["reviews"][0],
        "comment": "再確認して補足しました。",
        "expected_reviewed_at": old["reviewed_at"],
    }
    response = client.post("/api/peer-reviews/batch", json={"reviews": [changed]}, headers=HEADERS)
    assert response.status_code == 200, response.text
    stale = {**changed, "comment": "古い画面からの上書き"}
    assert (
        client.post(
            "/api/peer-reviews/batch", json={"reviews": [stale]}, headers=HEADERS
        ).status_code
        == 409
    )
    switch(client, "learner")
    # 再採点の前の画面の内容では確認できず、新しい採点結果は未確認のまま残る
    assert confirm_delivery(client, delivery, before).status_code == 409
    assert feedback_counts(client)["unread_count"] == 1
    with Session(engine) as db:
        row = db.get(PeerReview, old["peer_review_id"])
        assert row.feedback_seen_at is None and row.comment == "再確認して補足しました。"


def test_duplicate_answers_are_rejected_before_any_batch_write(database_api):
    client, engine = setup(database_api)
    review = payload()["reviews"][0]
    assert (
        client.post(
            "/api/peer-reviews/batch", json={"reviews": [review, review]}, headers=HEADERS
        ).status_code
        == 422
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(PeerReview)) == 0


def test_later_batch_conflict_rolls_back_earlier_review_and_grade_update(database_api):
    client, engine = setup(database_api)
    original = client.post("/api/peer-reviews/batch", json=payload(), headers=HEADERS).json()[
        "items"
    ]
    body = payload()
    body["reviews"][0].update(
        comment="先の変更", is_correct=False, expected_reviewed_at=original[0]["reviewed_at"]
    )
    body["reviews"][1].update(comment="競合する変更", expected_reviewed_at="2000-01-01T00:00:00Z")
    assert client.post("/api/peer-reviews/batch", json=body, headers=HEADERS).status_code == 409
    with Session(engine) as db:
        assert db.get(PeerReview, original[0]["peer_review_id"]).comment == "用語が正確です。"
        assert db.get(AnswerLog, 101).is_correct is True


def test_review_prompt_and_images_are_scoped_to_the_answer_subquestion(database_api):
    from app.models import Blank, QuestionImage, SubQuestion

    client, engine = setup(database_api)
    with Session(engine) as db:
        db.add_all(
            [
                SubQuestion(sub_question_id=1001, question_id=101, number=1, text="採点する小問"),
                SubQuestion(sub_question_id=1002, question_id=101, number=2, text="別の小問"),
            ]
        )
        db.flush()
        db.get(Blank, 101).sub_question_id = 1001
        db.add_all(
            [
                QuestionImage(
                    question_image_id=i + 1,
                    question_id=101,
                    sub_question_number=i,
                    image_path=f"images/fixture-{i}.png",
                )
                for i in range(3)
            ]
        )
        db.commit()
    row = next(
        row
        for row in client.get("/api/peer-reviews/assigned").json()["items"]
        if row["kind"] == "short_answer"
    )
    assert "採点する小問" in row["question_text"] and "別の小問" not in row["question_text"]
    assert [image["url"] for image in row["question_images"]] == [
        "/api/questions/101/images/1",
        "/api/questions/101/images/2",
    ]
