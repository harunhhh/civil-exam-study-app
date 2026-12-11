"""中間目標の本人限定保存と既存ユーザ情報の保護。"""

from datetime import UTC, datetime

import pytest
from conftest import login_as
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import StudyGoal, User

URL = "/api/me/study-goal"
ORIGIN = {"Origin": "http://testserver"}


def test_requires_login_and_origin(database_api):
    client, _ = database_api
    assert client.get(URL).status_code == 401
    assert client.put(URL, json={"goal": "目標"}, headers=ORIGIN).status_code == 401
    login_as(client, "learner")
    for headers in [{}, {"Origin": "https://untrusted.invalid"}]:
        assert client.put(URL, json={"goal": "目標"}, headers=headers).status_code == 403
    assert client.get(URL).json() == {"goal": ""}


def test_save_clear_relogin_and_user_isolation(database_api):
    client, engine = database_api
    login_as(client, "learner")
    assert client.get(URL).json() == {"goal": ""}
    with Session(engine) as db:
        before = db.get(User, 2).version
    for goal in ["今週は土工を復習する", "別の目標に変更"]:
        saved = client.put(URL, json={"goal": goal}, headers=ORIGIN)
        assert saved.status_code == 200, saved.text
        assert saved.json() == {"goal": goal}
    client.post("/api/auth/logout", headers=ORIGIN)
    login_as(client, "learner")
    assert client.get(URL).json() == {"goal": "別の目標に変更"}
    login_as(client)
    assert client.get(f"{URL}?user_id=2").json() == {"goal": ""}
    assert client.put(URL, json={"goal": "管理者本人"}, headers=ORIGIN).status_code == 200
    assert client.put(URL, json={"goal": "上書き", "user_id": 2}, headers=ORIGIN).status_code == 422
    login_as(client, "learner")
    assert client.get(URL).json() == {"goal": "別の目標に変更"}
    assert client.put(URL, json={"goal": "   "}, headers=ORIGIN).json() == {"goal": ""}
    assert client.get(URL).json() == {"goal": ""}
    with Session(engine) as db:
        assert db.get(User, 2).version == before
        assert db.scalar(select(func.count()).select_from(StudyGoal)) == 2
        assert db.get(StudyGoal, 1).goal == "管理者本人"


@pytest.mark.parametrize("goal", ["あ" * 80, "🙂" * 80, ""])
def test_accepts_eighty_unicode_characters_and_empty(database_api, goal):
    client, _ = database_api
    login_as(client, "learner")
    response = client.put(URL, json={"goal": goal}, headers=ORIGIN)
    assert response.status_code == 200, response.text
    assert client.get(URL).json() == {"goal": goal}


@pytest.mark.parametrize(
    "payload", [{"goal": "あ" * 81}, {"goal": "🙂" * 81}, {"goal": None}, {"goal": 42}, {}]
)
def test_invalid_input_does_not_erase_saved_goal(database_api, payload):
    client, _ = database_api
    login_as(client, "learner")
    client.put(URL, json={"goal": "保存済み"}, headers=ORIGIN)
    assert client.put(URL, json=payload, headers=ORIGIN).status_code == 422
    assert client.get(URL).json() == {"goal": "保存済み"}


def test_deleted_user_cannot_read_or_write_and_hard_delete_cascades(database_api):
    client, engine = database_api
    login_as(client, "learner")
    client.put(URL, json={"goal": "学習する"}, headers=ORIGIN)
    with Session(engine) as db:
        db.get(User, 2).deleted_at = datetime.now(UTC)
        db.commit()
    assert client.get(URL).status_code == 401
    assert client.put(URL, json={"goal": "変更"}, headers=ORIGIN).status_code == 401
    with Session(engine) as db:
        assert db.get(StudyGoal, 2).goal == "学習する"
        db.execute(delete(User).where(User.user_id == 2))
        db.commit()
        assert db.get(StudyGoal, 2) is None
