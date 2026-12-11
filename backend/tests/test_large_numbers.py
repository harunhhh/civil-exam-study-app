"""SQLite の整数を超える数を送っても 500 にならず、入力の誤り（422）になる。"""

import pytest
from conftest import login_as

from app.services.database import MAX_PAGE

TOO_LARGE = 2**63
ORIGIN = {"Origin": "http://testserver"}


@pytest.mark.parametrize(
    "path, params",
    [
        ("/api/me/question-browser", {"grade": 2, "page": TOO_LARGE}),
        ("/api/me/question-browser", {"grade": 2, "page": 10**30}),
        ("/api/me/question-browser", {"grade": 2, "page": MAX_PAGE + 1}),
        ("/api/me/question-browser", {"grade": 2, "year": TOO_LARGE}),
        ("/api/me/answers", {"page": TOO_LARGE}),
    ],
)
def test_learner_list_with_huge_number_is_rejected(database_api, path, params):
    client, _ = database_api
    login_as(client, "learner")
    response = client.get(path, params=params)
    assert response.status_code == 422, response.text


def test_last_allowed_page_is_an_empty_list(database_api):
    client, _ = database_api
    login_as(client, "learner")
    response = client.get("/api/me/question-browser", params={"grade": 2, "page": MAX_PAGE})
    assert response.status_code == 200
    assert response.json()["items"] == []


@pytest.mark.parametrize(
    "method, path, body",
    [
        ("put", "/api/me/question-browser/marks", {"blank_ids": [TOO_LARGE], "manual": True}),
        ("post", "/api/reports", {"question_id": TOO_LARGE, "content": "架空の報告"}),
    ],
)
def test_learner_write_with_huge_id_is_rejected(database_api, method, path, body):
    client, _ = database_api
    login_as(client, "learner")
    response = getattr(client, method)(path, json=body, headers=ORIGIN)
    assert response.status_code == 422, response.text


@pytest.mark.parametrize("path", ["/api/admin/users", "/api/admin/reports"])
def test_admin_list_with_huge_page_is_rejected(database_api, path):
    client, _ = database_api
    login_as(client, "admin")
    response = client.get(path, params={"page": TOO_LARGE})
    assert response.status_code == 422, response.text
