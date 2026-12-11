from datetime import UTC, datetime

from conftest import create_test_question, login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_questions_api import HEADERS, question_payload, seed_field

from app.models import AnswerLog, BlankImage, Explanation


def create(client, number=1, year=2023):
    payload = question_payload()
    payload.update(number=number, year=year)
    return create_test_question(client, payload)


def test_browse_answers_explanations_images_without_changing_history(database_api):
    client, engine = database_api
    seed_field(engine)
    login_as(client)
    q = create(client)
    bid = q["blanks"][0]["blank_id"]
    with Session(engine) as db:
        db.add_all(
            [
                Explanation(
                    blank_id=bid,
                    body="古い解説",
                    updated_by=1,
                    updated_at=datetime(2025, 1, 1, tzinfo=UTC),
                ),
                Explanation(
                    blank_id=bid, body="新しい解説", updated_by=1, updated_at=datetime.now(UTC)
                ),
                BlankImage(
                    blank_id=bid,
                    image_path="images/fake.png",
                    label="説明図",
                    purpose="explanation",
                ),
                BlankImage(
                    blank_id=bid, image_path="images/alt.png", label="別解図", purpose="alternative"
                ),
            ]
        )
        db.commit()
    login_as(client, "learner")
    response = client.get("/api/me/question-browser?grade=2&field=架空分野&year=2023")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["total"] == 1
    answer = data["items"][0]["answers"][0]
    assert answer["correct_answer"] == "架空正答"
    assert answer["explanation"] == "新しい解説"
    assert [x["purpose"] for x in answer["images"]] == ["explanation", "alternative"]
    assert not answer["wrong"] and not answer["manual"]
    assert "correct_answer" not in data["items"][0]["question"]["blanks"][0]
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 0


def test_wrong_and_manual_are_independent_persist_and_new_mistake_reappears(database_api):
    client, engine = database_api
    seed_field(engine)
    login_as(client)
    q = create(client)
    bid = q["blanks"][0]["blank_id"]
    login_as(client, "learner")

    def state():
        return client.get("/api/me/question-browser?grade=2").json()["items"][0]["answers"][0]

    def update(**changes):
        r = client.put(
            "/api/me/question-browser/marks", json={"blank_ids": [bid], **changes}, headers=HEADERS
        )
        assert r.status_code == 200, r.text
        return r.json()[str(bid)]

    assert update(manual=True) == {"manual": True, "wrong": False}

    def wrong():
        r = client.post(
            "/api/answers",
            json={
                "question_id": q["question_id"],
                "answers": [{"blank_id": bid, "answer": "架空誤答"}],
            },
            headers=HEADERS,
        )
        assert r.status_code == 200, r.text

    wrong()
    assert state()["wrong"] and state()["manual"]
    assert update(clear_wrong=True) == {"wrong": False, "manual": True}
    login_as(client, "learner")
    assert not state()["wrong"] and state()["manual"]
    wrong()
    assert state()["wrong"] and state()["manual"]
    assert update(manual=False) == {"wrong": True, "manual": False}
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 2
    login_as(client)
    assert not state()["wrong"] and not state()["manual"]


def test_filters_pages_deleted_questions_and_permission_validation(database_api):
    client, engine = database_api
    assert client.get("/api/me/question-browser?grade=2").status_code == 401
    seed_field(engine)
    login_as(client)
    old = create(client, 1, 2023)
    new = create(client, 2, 2025)
    r = client.get("/api/me/question-browser?grade=2&per_page=1").json()
    assert r["total"] == 2 and r["items"][0]["question"]["question_id"] == new["question_id"]
    assert (
        client.get("/api/me/question-browser?grade=2&per_page=1&page=2").json()["items"][0][
            "question"
        ]["question_id"]
        == old["question_id"]
    )
    assert client.get("/api/me/question-browser?grade=1").json()["total"] == 0
    assert client.get("/api/me/question-browser?grade=2&field=不存在").json()["total"] == 0
    assert client.get("/api/me/question-browser?grade=2&year=2023").json()["total"] == 1
    assert client.get("/api/me/question-browser?grade=3").status_code == 422
    bid = old["blanks"][0]["blank_id"]
    data = {"blank_ids": [bid], "manual": True}
    assert (
        client.put(
            "/api/me/question-browser/marks", json=data, headers={"Origin": "https://evil.example"}
        ).status_code
        == 403
    )
    assert (
        client.put(
            "/api/me/question-browser/marks", json={**data, "user_id": 2}, headers=HEADERS
        ).status_code
        == 422
    )
    assert (
        client.put(
            "/api/me/question-browser/marks", json={"blank_ids": [bid]}, headers=HEADERS
        ).status_code
        == 400
    )
    assert (
        client.delete(f"/api/admin/questions/{old['question_id']}", headers=HEADERS).status_code
        == 204
    )
    assert client.get("/api/me/question-browser?grade=2").json()["total"] == 1
    assert (
        client.put("/api/me/question-browser/marks", json=data, headers=HEADERS).status_code == 404
    )
    assert (
        client.put(
            "/api/me/question-browser/marks",
            json={"blank_ids": [999999], "manual": True},
            headers=HEADERS,
        ).status_code
        == 404
    )
