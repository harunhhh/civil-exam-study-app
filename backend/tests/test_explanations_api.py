from conftest import create_test_question, login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_questions_api import question_payload, seed_field

from app.models import Explanation

HEADERS = {"Origin": "http://testserver"}


def test_explanation_updates_append_and_invalid_bulk_is_atomic(database_api):
    client, engine = database_api
    seed_field(engine)
    login_as(client)
    question = create_test_question(client, question_payload())
    qid, bid = question["question_id"], question["blanks"][0]["blank_id"]
    for body in ["架空旧解説", "架空新解説"]:
        result = client.put(
            f"/api/admin/questions/{qid}/explanations",
            json={"explanations": [{"blank_id": bid, "body": body}]},
            headers=HEADERS,
        )
        assert result.status_code == 200
        assert result.json()["explanations"][0]["updated_by"] == 1
    assert (
        client.get(f"/api/admin/questions/{qid}").json()["blanks"][0]["explanation"] == "架空新解説"
    )
    rejected = client.put(
        f"/api/admin/questions/{qid}/explanations",
        json={
            "explanations": [
                {"blank_id": bid, "body": "追加しない"},
                {"blank_id": 999, "body": "別問題"},
            ]
        },
        headers=HEADERS,
    )
    assert rejected.status_code == 400
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Explanation)) == 2
    login_as(client, "learner")
    assert (
        client.put(
            f"/api/admin/questions/{qid}/explanations",
            json={"explanations": [{"blank_id": bid, "body": "架空"}]},
            headers=HEADERS,
        ).status_code
        == 403
    )
