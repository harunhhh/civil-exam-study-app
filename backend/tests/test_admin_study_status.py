from conftest import login_as

HEADERS = {"Origin": "http://testserver"}


def test_grade_records_show_target_grade_and_studying(database_api):
    client, _ = database_api
    login_as(client, "learner")
    response = client.put(
        "/api/me/exam-settings",
        json={"target_grade": "both", "is_studying": False, "selected_exam_date_ids": []},
        headers=HEADERS,
    )
    assert response.status_code == 200
    client.post("/api/auth/logout", headers=HEADERS)
    login_as(client)

    users = client.get("/api/admin/grades/records").json()["users"]
    learner = next(user for user in users if user["email"] == "learner@example.com")
    assert learner["target_grade"] == "both"
    assert learner["is_studying"] is False
    admin = next(user for user in users if user["email"] == "admin@example.com")
    assert admin["target_grade"] is None
    assert admin["is_studying"] is True
