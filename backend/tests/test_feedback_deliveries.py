"""送信単位の一覧・本人限定参照・一括確認と再送を検証する。"""

import json
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS
from test_mock_exam_reviewers import switch
from test_mock_question_feedback import feedback_payload, submitted_exam

from app.models import (
    Blank,
    ExperienceFormat,
    Explanation,
    KeyPoint,
    MockExamAttempt,
    QuestionImage,
    SubQuestion,
)


def send(client, exam, path):
    body = feedback_payload(client.get(path).json(), exam["mock_exam_id"])
    response = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert response.status_code == 200, response.text


def test_delivery_groups_questions_and_acknowledges_atomically(database_api):
    client, engine, exam, path = submitted_exam(database_api)
    with Session(engine) as db:
        db.add_all(
            [
                Explanation(blank_id=3, body="設問の条件を確認", updated_at=datetime.now(UTC)),
                KeyPoint(blank_id=4, display_order=1, text="対策の理由を示す"),
            ]
        )
        db.get(SubQuestion, 101).text = "受験後に編集した小問"
        attempt = db.scalar(select(MockExamAttempt))
        figure = {"label": "受験時の図", "url": "/api/questions/3/images/500"}
        units = [
            {**unit, "question": {**unit["question"], "images": [figure]}}
            if unit["slot_index"] == 1
            else unit
            for unit in attempt.state["units"]
        ]
        attempt.state = {**attempt.state, "units": units}
        db.commit()
    send(client, exam, path)
    switch(client, "learner")
    root = "/api/peer-reviews/feedback-deliveries"
    listing = client.get(root).json()
    assert listing["total"] == listing["unread_count"] == 1
    group = listing["items"][0]
    assert group["question_count"] == 3
    detail_path = root + "/" + group["delivery_id"]
    detail = client.get(detail_path).json()["items"]
    assert len(detail) == 3
    assert detail[0]["explanation"] is None
    assert "設問の条件を確認" in detail[1]["explanation"]
    assert detail[1]["key_points"] == ["解答ロ：対策の理由を示す"]
    assert "小問1：記述1" in detail[1]["question_text"]
    assert "小問2：記述2" in detail[1]["question_text"]
    assert "受験後に編集した小問" not in detail[1]["question_text"]
    assert detail[1]["question_images"] == [figure]
    assert detail[0]["question_images"] == []
    assert detail[2]["question_text"]
    body = {
        "items": [
            {
                "kind": item["feedback_kind"],
                "id": item["feedback_id"],
                "expected_reviewed_at": item["reviewed_at"],
            }
            for item in detail
        ]
    }
    assert (
        client.post(
            detail_path + "/seen", json={"items": body["items"][:1]}, headers=HEADERS
        ).status_code
        == 409
    )
    assert client.get(root).json()["unread_count"] == 1
    switch(client, "admin")
    assert client.get(detail_path).status_code == 404
    assert client.post(detail_path + "/seen", json=body, headers=HEADERS).status_code == 404
    switch(client, "learner")
    assert client.post(detail_path + "/seen", json=body, headers=HEADERS).status_code == 200
    assert client.get(root).json()["unread_count"] == 0
    assert client.get(root + "?unread_only=true").json()["items"] == []
    switch(client, "admin")
    # 同じ内容の再送は通知を増やさず、1問の変更を含む再送は全3問を同じまとまりへ移す。
    send(client, exam, path)
    payload = feedback_payload(client.get(path).json(), exam["mock_exam_id"])
    payload["items"][0]["comment"] = "再確認してください"
    assert client.post(path + "/feedback", json=payload, headers=HEADERS).status_code == 200
    switch(client, "learner")
    listing = client.get(root).json()
    assert listing["total"] == listing["unread_count"] == 1
    assert listing["items"][0]["question_count"] == 3
    assert listing["items"][0]["delivery_id"] != group["delivery_id"]
    assert client.post(detail_path + "/seen", json=body, headers=HEADERS).status_code == 404


def test_linked_home_lists_delivered_questions_with_deadline_filter(database_api):
    from datetime import timedelta

    from test_announcement_learning_progress import seed_notice

    from app.models import Announcement

    client, engine = database_api
    notice = seed_notice(client, engine)
    root = "/api/admin/announcements?linked_only=true"
    result = client.get(root + "&linked_status=published")
    assert result.status_code == 200, result.text
    assert [row["announcement_id"] for row in result.json()["items"]] == [notice]
    with Session(engine) as db:
        db.get(Announcement, notice).expires_at = datetime.now(UTC) - timedelta(days=1)
        db.commit()
    assert client.get(root + "&linked_status=published").json()["items"] == []
    assert (
        client.get(root + "&linked_status=expired").json()["items"][0]["announcement_id"] == notice
    )
    switch(client, "learner")
    assert client.get(root).status_code == 403


def test_peer_batch_also_appears_as_one_delivery(database_api):
    from test_peer_feedback_batch import payload, setup

    client, _engine = setup(database_api)
    sent = client.post("/api/peer-reviews/batch", json=payload(), headers=HEADERS)
    assert sent.status_code == 200, sent.text
    switch(client, "learner")
    listing = client.get("/api/peer-reviews/feedback-deliveries").json()
    assert listing["total"] == listing["unread_count"] == 1
    assert listing["items"][0]["question_count"] == 2


def test_peer_delivery_includes_reflection_when_model_answer_is_blank(database_api):
    from test_peer_feedback_batch import payload, setup

    client, engine = setup(database_api)
    sent = client.post("/api/peer-reviews/batch", json=payload(), headers=HEADERS)
    assert sent.status_code == 200, sent.text
    with Session(engine) as db:
        sub_question = SubQuestion(question_id=101, number=1, text="条件を具体的に説明せよ。")
        db.add(sub_question)
        db.flush()
        blank = db.get(Blank, 101)
        blank.correct_answer = ""
        blank.sub_question_id = sub_question.sub_question_id
        db.add_all(
            [
                QuestionImage(question_id=101, label="共通図", image_path="images/common.png"),
                QuestionImage(
                    question_id=101,
                    label="小問の図",
                    image_path="images/part.png",
                    sub_question_number=1,
                ),
                QuestionImage(
                    question_id=101,
                    label="別の小問",
                    image_path="images/other.png",
                    sub_question_number=2,
                ),
            ]
        )
        form = db.get(ExperienceFormat, 1)
        form.prompt_config = json.dumps(
            {
                **json.loads(form.prompt_config),
                "document": {"introduction": "担当した工事の概要を記述せよ。"},
            }
        )
        db.commit()
    switch(client, "learner")
    root = "/api/peer-reviews/feedback-deliveries"
    delivery = client.get(root).json()["items"][0]
    detail = client.get(f"{root}/{delivery['delivery_id']}").json()["items"]
    short = next(row for row in detail if isinstance(row["learner_answer"], str))
    assert short["model_answer"] == ""
    assert short["explanation"] == "品質規定方式と工法規定方式がある。"
    assert len(short["key_points"]) == 1
    assert short["question_text"] == (
        "土工の締固め管理方式について述べよ。\n\n小問1：条件を具体的に説明せよ。"
    )
    assert [figure["label"] for figure in short["question_images"]] == ["共通図", "小問の図"]
    experience = next(row for row in detail if isinstance(row["learner_answer"], list))
    assert experience["question_text"] == "担当した工事の概要を記述せよ。"
