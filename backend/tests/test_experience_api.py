from datetime import UTC, datetime

from conftest import login_as, own_experience_answer, own_experience_answers
from sqlalchemy.orm import Session

from app.models import ExperienceAnswer, PeerReview, User

HEADERS = {"Origin": "http://testserver"}
FORMAT = {
    "title": "架空の経験記述",
    "grade": "2",
    "sections": [
        {"label": "工事名", "hint": "架空の説明", "max_chars": 20},
        {"label": "留意した点"},
    ],
    "is_active": True,
}


def create_format(client, **changes):
    response = client.post(
        "/api/admin/experience-formats", json={**FORMAT, **changes}, headers=HEADERS
    )
    assert response.status_code == 201, response.text
    return response.json()


def switch(client, role):
    client.post("/api/auth/logout", headers=HEADERS)
    login_as(client, role)


def test_admin_formats_and_learner_sees_only_active(database_api):
    client, _ = database_api
    login_as(client)
    shown = create_format(client)
    hidden = create_format(client, title="出さない形式", is_active=False)
    assert shown["sections"][0] == {"label": "工事名", "hint": "架空の説明", "max_chars": 20}
    assert shown["sections"][1] == {"label": "留意した点", "hint": "", "max_chars": None}
    assert [row["title"] for row in client.get("/api/admin/experience-formats").json()] == [
        "架空の経験記述",
        "出さない形式",
    ]
    switch(client, "learner")
    assert [
        row["experience_format_id"] for row in client.get("/api/experience-formats").json()
    ] == [shown["experience_format_id"]]
    assert client.get("/api/admin/experience-formats").status_code == 403
    assert (
        client.post(
            "/api/me/experience-answers",
            json={"experience_format_id": hidden["experience_format_id"], "answers": ["a", "b"]},
            headers=HEADERS,
        ).status_code
        == 404
    )


def test_format_update_conflict_and_delete_rules(database_api):
    client, _ = database_api
    login_as(client)
    form = create_format(client)
    path = f"/api/admin/experience-formats/{form['experience_format_id']}"
    updated = client.put(
        path,
        json={**FORMAT, "title": "直した", "expected_updated_at": form["updated_at"]},
        headers=HEADERS,
    )
    assert updated.status_code == 200 and updated.json()["title"] == "直した"
    stale = client.put(
        path, json={**FORMAT, "expected_updated_at": form["updated_at"]}, headers=HEADERS
    )
    assert stale.status_code == 409
    switch(client, "learner")
    client.post(
        "/api/me/experience-answers",
        json={"experience_format_id": form["experience_format_id"], "answers": ["工事", ""]},
        headers=HEADERS,
    )
    switch(client, "admin")
    assert client.delete(path, headers=HEADERS).status_code == 400
    assert client.get("/api/admin/experience-formats").json()[0]["answer_count"] == 1
    empty = create_format(client, title="答えなし")
    assert (
        client.delete(
            f"/api/admin/experience-formats/{empty['experience_format_id']}", headers=HEADERS
        ).status_code
        == 204
    )


def test_learner_saves_rewrites_and_only_owner_and_admin_see(database_api):
    client, engine = database_api
    login_as(client)
    form = create_format(client)
    switch(client, "learner")
    body = {"experience_format_id": form["experience_format_id"], "answers": ["架空工事", "留意"]}
    assert (
        client.post(
            "/api/me/experience-answers",
            json={**body, "answers": ["あ" * 21, ""]},
            headers=HEADERS,
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/me/experience-answers", json={**body, "answers": ["", " "]}, headers=HEADERS
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/me/experience-answers", json={**body, "answers": ["1つだけ"]}, headers=HEADERS
        ).status_code
        == 400
    )
    saved = client.post("/api/me/experience-answers", json=body, headers=HEADERS).json()
    answer_path = f"/api/me/experience-answers/{saved['experience_answer_id']}"
    rewritten = client.put(
        answer_path,
        json={
            **body,
            "answers": ["架空工事", "書き直し"],
            "expected_updated_at": saved["updated_at"],
        },
        headers=HEADERS,
    )
    assert rewritten.status_code == 200 and rewritten.json()["answers"][1] == "書き直し"
    listed = own_experience_answers(client)
    assert listed["total"] == 1 and listed["items"][0]["sections"][0]["label"] == "工事名"
    assert listed["items"][0]["peer_review"] is None
    assert listed["items"][0]["review_request_mode"] == "explicit"
    assert listed["items"][0]["review_requested_at"] is None
    req_res = client.post(
        f"{answer_path}/review-request",
        json={"expected_updated_at": rewritten.json()["updated_at"]},
        headers=HEADERS,
    )
    assert req_res.status_code == 200 and req_res.json()["review_requested_at"] is not None

    # ほかの学習者からは見えない（あるかどうかも教えない）
    with Session(engine) as db:
        other = User(login_id="other@example.com", name="別の学習者", role="learner")
        other.password_hash = db.get(User, 2).password_hash
        db.add(other)
        db.commit()
    client.post("/api/auth/logout", headers=HEADERS)
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "other@example.com", "password": "dummy-password!"},
            headers=HEADERS,
        ).status_code
        == 200
    )
    assert client.put(answer_path, json=body, headers=HEADERS).status_code == 404

    switch(client, "admin")
    history = client.get("/api/admin/learners/2/experience-answers").json()
    assert history["total"] == 1 and history["items"][0]["answers"][1] == "書き直し"


def test_reviewed_answer_cannot_be_rewritten(database_api):
    client, engine = database_api
    login_as(client)
    form = create_format(client)
    switch(client, "learner")
    body = {"experience_format_id": form["experience_format_id"], "answers": ["工事", "点"]}
    saved = client.post("/api/me/experience-answers", json=body, headers=HEADERS).json()
    with Session(engine) as db:
        db.add(
            PeerReview(
                experience_answer_id=saved["experience_answer_id"],
                reviewer_user_id=1,
                is_correct=True,
                comment="よく書けています",
                reviewed_at=datetime.now(UTC),
            )
        )
        db.commit()
        assert db.get(ExperienceAnswer, saved["experience_answer_id"]) is not None
    path = f"/api/me/experience-answers/{saved['experience_answer_id']}"
    assert (
        own_experience_answer(client, saved["experience_answer_id"])["peer_review"]["comment"]
        == "よく書けています"
    )
    assert client.put(path, json=body, headers=HEADERS).status_code == 400


def test_experience_answers_require_login(database_api):
    client, _ = database_api
    assert client.get("/api/experience-formats").status_code == 401
    assert client.post("/api/me/experience-answers", json={}, headers=HEADERS).status_code == 401
