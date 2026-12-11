from datetime import UTC, datetime

import pytest
from conftest import login_as
from sqlalchemy.orm import Session

from app.models import User

HEADERS = {"Origin": "http://testserver"}
URL = "/api/admin/users/2/study-status"


def test_admin_toggles_both_ways_without_touching_other_fields(database_api):
    client, engine = database_api
    with Session(engine) as db:
        user = db.get(User, 2)
        user.target_grade = "both"
        user.locked_at = datetime.now(UTC)
        user.failed_login_count = 3
        db.commit()
        original = (
            user.login_id,
            user.name,
            user.role,
            user.password_hash,
            user.target_grade,
            user.locked_at,
            user.failed_login_count,
        )
        version = user.version
    login_as(client)
    for value in (False, True):
        response = client.patch(
            URL, json={"is_studying": value, "version": version}, headers=HEADERS
        )
        assert response.status_code == 200
        assert response.json()["is_studying"] is value
        assert response.json()["version"] == version + 1
        assert response.json()["target_grade"] == "both"
        version = response.json()["version"]
    with Session(engine) as db:
        user = db.get(User, 2)
        assert (
            user.login_id,
            user.name,
            user.role,
            user.password_hash,
            user.target_grade,
            user.locked_at,
            user.failed_login_count,
        ) == original


def test_stale_admin_toggle_is_rejected(database_api):
    client, _ = database_api
    login_as(client)
    first = client.patch(URL, json={"is_studying": False, "version": 1}, headers=HEADERS)
    assert first.status_code == 200
    stale = client.patch(URL, json={"is_studying": True, "version": 1}, headers=HEADERS)
    assert stale.status_code == 409
    user = next(u for u in client.get("/api/admin/users").json()["items"] if u["user_id"] == 2)
    assert user["is_studying"] is False


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"is_studying": True},
        {"is_studying": "false", "version": 1},
        {"is_studying": 0, "version": 1},
        {"is_studying": True, "version": 1, "target_grade": "2"},
    ],
)
def test_only_boolean_status_and_version_are_accepted(database_api, payload):
    client, _ = database_api
    login_as(client)
    assert client.patch(URL, json=payload, headers=HEADERS).status_code == 422


def test_requires_admin_and_origin(database_api):
    client, _ = database_api
    payload = {"is_studying": False, "version": 1}
    assert client.patch(URL, json=payload, headers=HEADERS).status_code == 401
    login_as(client, role="learner")
    assert client.patch(URL, json=payload, headers=HEADERS).status_code == 403
    login_as(client)
    assert client.patch(URL, json=payload).status_code == 403


def test_only_active_learners_can_be_changed(database_api):
    client, engine = database_api
    login_as(client)
    payload = {"is_studying": False, "version": 1}
    assert (
        client.patch("/api/admin/users/1/study-status", json=payload, headers=HEADERS).status_code
        == 400
    )
    assert (
        client.patch("/api/admin/users/999/study-status", json=payload, headers=HEADERS).status_code
        == 404
    )
    with Session(engine) as db:
        db.get(User, 2).deleted_at = datetime.now(UTC)
        db.commit()
    assert client.patch(URL, json=payload, headers=HEADERS).status_code == 404
