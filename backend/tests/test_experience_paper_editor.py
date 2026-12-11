"""問題用紙の説明・11解答欄・旧形式との互換性と回答保持。"""

from conftest import login_as, own_experience_answer
from test_experience_api import HEADERS, create_format, switch


def document():
    return {
        "introduction": "経験した工事を記述してください。",
        "overview_title": "工事概要",
        "overview_instruction": "以下を明確に記述してください。",
        "notice": "注意書き",
        "question1_title": "設問1",
        "question1_instruction": "安全管理を記述してください。",
        "question2_title": "設問2",
        "question2_instruction": "工程管理を記述してください。",
    }


def paper():
    return {
        "title": "編集用の経験記述",
        "grade": "2",
        "is_active": True,
        "document": document(),
        "sections": [
            {
                "label": f"記入欄{i + 1}",
                "group": "overview" if i < 7 else "question1" if i < 9 else "question2",
            }
            for i in range(11)
        ],
    }


def test_document_round_trip_and_existing_answers_are_preserved(database_api):
    client, _engine = database_api
    login_as(client)
    form = create_format(client, **paper())
    assert len(form["sections"]) == 11 and form["document"] == document()
    path = f"/api/admin/experience-formats/{form['experience_format_id']}"
    switch(client, "learner")
    assert client.get("/api/experience-formats").json()[0]["document"] == document()
    response = client.post(
        "/api/me/experience-answers",
        json={
            "experience_format_id": form["experience_format_id"],
            "answers": [f"回答{i}" for i in range(11)],
        },
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    answer = response.json()
    switch(client, "admin")
    changed = paper()
    changed["document"]["question1_instruction"] = "品質管理に関して記述してください。"
    changed["sections"][7]["label"] = "品質管理上の技術的課題"
    result = client.put(
        path, json={**changed, "expected_updated_at": form["updated_at"]}, headers=HEADERS
    )
    assert result.status_code == 200, result.text
    assert result.json()["document"] == changed["document"]
    shortened = {
        **changed,
        "sections": changed["sections"][:-1],
        "expected_updated_at": result.json()["updated_at"],
    }
    assert client.put(path, json=shortened, headers=HEADERS).status_code == 400
    # 旧クライアントが新項目を省略しても説明文を消さない。
    no_document = {key: value for key, value in changed.items() if key != "document"}
    no_document["expected_updated_at"] = result.json()["updated_at"]
    result = client.put(path, json=no_document, headers=HEADERS)
    assert result.status_code == 200 and result.json()["document"] == changed["document"]
    switch(client, "learner")
    saved = own_experience_answer(client, answer["experience_answer_id"])
    assert saved["answers"] == [f"回答{i}" for i in range(11)]
    assert saved["sections"][7]["label"] == "品質管理上の技術的課題"


def test_paper_is_in_mock_attempt_snapshot(database_api):
    from test_mock_exam_builder import setup
    from test_mock_exam_flow import publish, start

    client, _engine = setup(database_api)
    form = create_format(client, **paper())
    response = client.post(
        "/api/admin/mock-exams",
        json={
            "title": "経験記述の試験",
            "grade": "2",
            "exam_stage": "2",
            "time_limit_minutes": 135,
            "sections": [
                {
                    "key": "main",
                    "time_limit_minutes": 135,
                    "items": [{"experience_format_id": form["experience_format_id"]}],
                }
            ],
        },
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    exam = response.json()
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    assert attempt["units"][0]["experience"]["document"] == document()
    assert len(attempt["units"][0]["experience"]["sections"]) == 11
    switch(client, "admin")
    updated = paper()
    updated["document"]["introduction"] = "あとから変更した説明"
    changed = client.put(
        f"/api/admin/experience-formats/{form['experience_format_id']}",
        json={**updated, "expected_updated_at": form["updated_at"]},
        headers=HEADERS,
    )
    assert changed.status_code == 200, changed.text
    switch(client, "learner")
    original = client.get(f"/api/me/mock-exam-attempts/{attempt['attempt_id']}")
    assert (
        original.status_code == 200
        and original.json()["units"][0]["experience"]["document"] == document()
    )
