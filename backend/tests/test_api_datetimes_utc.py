"""日時を返す API は、UTC であることを示す印（Z または +00:00）を付ける。

SQLite から読むと時差が落ちるため、付け忘れると画面（new Date）が日本時間として読み、
9 時間ずれて表示される（ホームの「前回の続き」で起きた）。
"""

from conftest import create_test_question, login_as
from test_explanations_api import HEADERS, question_payload, seed_field
from test_first_exam_mock_connection import fixture
from test_learning_sessions import URL, seed, start, update


def has_offset(value: str) -> bool:
    return value.endswith(("Z", "+00:00"))


def test_learning_session_updated_at_has_utc_offset(database_api):
    client, engine = database_api
    seed(engine)
    login_as(client, "learner")
    state = update(client, start(client), "draft", answers={"1": "途中"})
    latest = client.get(f"{URL}/latest?grade=2").json()
    assert has_offset(state["updated_at"]) and has_offset(latest["updated_at"])


def test_first_exam_question_dates_have_utc_offset(database_api):
    client, _, _, _ = fixture(database_api)
    row = client.get("/api/admin/first-exam-questions/1").json()
    assert has_offset(row["created_at"]) and has_offset(row["updated_at"])
    listed = client.get("/api/admin/first-exam-questions").json()["items"]
    assert listed and all(has_offset(item["updated_at"]) for item in listed)


def test_saved_explanation_updated_at_has_utc_offset(database_api):
    client, engine = database_api
    seed_field(engine)
    login_as(client)
    question = create_test_question(client, question_payload())
    saved = client.put(
        f"/api/admin/questions/{question['question_id']}/explanations",
        json={
            "explanations": [{"blank_id": question["blanks"][0]["blank_id"], "body": "架空の解説"}]
        },
        headers=HEADERS,
    )
    assert saved.status_code == 200, saved.text
    assert has_offset(saved.json()["explanations"][0]["updated_at"])
