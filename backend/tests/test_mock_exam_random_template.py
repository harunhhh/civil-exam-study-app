from test_mock_exam_builder import setup
from test_mock_exam_flow import HEADERS, add_short_answer, publish
from test_mock_exam_reviewers import switch


def test_quiz_mock_exam_template_random(database_api):
    client, engine = setup(database_api)
    add_short_answer(engine)

    # 1. mode="mock_exam" で複数年度 / 未指定 のランダムテンプレート出題
    res = client.post(
        "/api/quiz-sessions",
        json={
            "grade": 2,
            "mode": "mock_exam",
            "years": [2023, 2024],
        },
        headers=HEADERS,
    )
    assert res.status_code == 200, res.text
    data = res.json()
    questions = data["questions"]
    assert len(questions) > 0
    # 番号順にソートされていること
    numbers = [q.get("number") for q in questions if q.get("number") is not None]
    assert numbers == sorted(numbers)

    # 2. 単一年度指定の場合はその年度のみ
    res_single = client.post(
        "/api/quiz-sessions",
        json={
            "grade": 2,
            "mode": "mock_exam",
            "years": [2023],
        },
        headers=HEADERS,
    )
    assert res_single.status_code == 200, res_single.text
    data_single = res_single.json()
    assert len(data_single["questions"]) > 0


def test_mock_exam_attempt_randomize_template(database_api):
    client, engine = setup(database_api)
    add_short_answer(engine)

    # 個人採点モードの模試を作成 (Question 1, Question 3)
    payload = {
        "title": "テンプレート形式ランダム出題テスト模試",
        "grade": "2",
        "exam_stage": "2",
        "grading_mode": "individual",
        "time_limit_minutes": 60,
        "sections": [
            {
                "key": "main",
                "time_limit_minutes": 60,
                "items": [
                    {"question_id": 1, "experience_format_id": None},
                    {"question_id": 3, "experience_format_id": None},
                ],
            }
        ],
    }
    created = client.post("/api/admin/mock-exams", json=payload, headers=HEADERS)
    assert created.status_code == 201, created.text
    exam = created.json()
    publish(client, exam)
    exam_id = exam["mock_exam_id"]

    # 学習者に切り替え
    switch(client, "learner")

    # 1. 通常出題 (randomize=False)
    res_normal = client.post(
        f"/api/mock-exams/{exam_id}/attempts",
        json={"section_key": "main", "individual": True, "randomize": False},
        headers=HEADERS,
    )
    assert res_normal.status_code == 200
    normal_attempt = res_normal.json()
    assert "（ランダム出題）" not in normal_attempt["title"]

    # 2. テンプレート形式ランダム出題 (randomize=True)
    res_random = client.post(
        f"/api/mock-exams/{exam_id}/attempts",
        json={"section_key": "main", "individual": True, "randomize": True, "retake": True},
        headers=HEADERS,
    )
    assert res_random.status_code == 200
    random_attempt = res_random.json()
    assert "（ランダム出題）" in random_attempt["title"]
    assert len(random_attempt["units"]) == 2
    for unit in random_attempt["units"]:
        assert unit["question"] is not None
