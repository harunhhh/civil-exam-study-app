from datetime import UTC, datetime

from conftest import create_test_question, login_as
from sqlalchemy.orm import Session
from test_questions_api import question_payload, seed_field

from app.models import Explanation


def test_protected_blank_names_reason_and_available_action(database_api):
    client, engine = database_api
    seed_field(engine)
    login_as(client)
    headers = {"Origin": "http://testserver"}
    data = question_payload()
    created = create_test_question(client, data)
    blank_id = created["blanks"][0]["blank_id"]
    with Session(engine) as db:
        db.add(
            Explanation(
                blank_id=blank_id, body="架空解説", updated_by=1, updated_at=datetime.now(UTC)
            )
        )
        db.commit()
    data["text"] = "架空{{ロ}}"
    data["blanks"] = [{"label": "ロ", "correct_answer": "架空正答"}]
    response = client.put(
        f"/api/admin/questions/{created['question_id']}", json=data, headers=headers
    )
    assert response.status_code == 400
    message = response.json()["detail"]
    assert "空欄（イ）" in message and "解説" in message
    assert "正答や選択肢は編集できます" in message and "問題の削除" in message
    result = client.get(f"/api/admin/questions/{created['question_id']}").json()
    assert result["blanks"][0]["blank_id"] == blank_id
    assert result["blanks"][0]["explanation"] == "架空解説"
