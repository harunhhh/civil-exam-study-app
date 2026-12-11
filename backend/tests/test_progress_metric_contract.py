from conftest import login_as
from test_quiz_database import add_dummy_questions


def test_progress_schema_explains_distinct_units(database_api):
    client, _ = database_api
    schemas = client.get("/openapi.json").json()["components"]["schemas"]
    progress = schemas["LearningProgress"]["properties"]
    assert "空欄" in progress["accuracy"]["description"]
    assert "重複なし" in progress["question_count"]["description"]
    assert "再解答と未回答" in progress["answered_count"]["description"]


def test_repeated_answers_keep_existing_counts_and_response_keys(database_api):
    client, engine = database_api
    add_dummy_questions(engine)
    login_as(client, "learner")
    for answer in ["架空誤答", "架空正答"]:
        response = client.post(
            "/api/answers",
            json={"question_id": 1, "answers": [{"blank_id": 1, "answer": answer}]},
            headers={"Origin": "http://testserver"},
        )
        assert response.status_code == 200
    result = client.get("/api/me/progress").json()
    assert set(result) == {
        "fields",
        "answered_count",
        "correct_count",
        "question_count",
        "accuracy",
        "last_answered_at",
    }
    assert (
        result["question_count"] == 1 and result["answered_count"] == 2 and result["accuracy"] == 50
    )
    assert client.get("/api/me/answers").json()["total"] == 2
