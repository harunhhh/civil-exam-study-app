"""管理者を明示的な採点ペアに指定し、再取得して保持する。"""

from conftest import login_as
from test_mock_exam_reviewers import HEADERS, setup


def test_admin_reviewer_is_available_and_assignment_roundtrips(database_api):
    client, engine = database_api
    setup(engine)
    login_as(client)
    path = "/api/admin/mock-exams/1/reviewer-assignments"
    response = client.put(
        path,
        headers=HEADERS,
        json={
            "assignments": [{"examinee_user_id": 2, "reviewer_user_id": 1}],
        },
    )
    assert response.status_code == 200, response.text
    saved = client.get(path).json()
    assert any(row["user_id"] == 1 and row["role"] == "admin" for row in saved["candidates"])
    learner = next(row for row in saved["examinees"] if row["user_id"] == 2)
    assert learner["reviewer"]["user_id"] == 1
