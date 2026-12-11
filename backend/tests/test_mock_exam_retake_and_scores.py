from test_mock_exam_builder import setup
from test_mock_exam_flow import HEADERS, add_short_answer, publish
from test_mock_exam_reviewers import switch


def test_mock_exam_retake_and_self_assessment(database_api):
    client, engine = setup(database_api)
    add_short_answer(engine)

    # 個人採点モードの模試を作成 (Question 1: 穴埋め/選択, Question 3: 記述)
    payload = {
        "title": "個人採点・リテイクテスト模試",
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

    # 1. 模試開始（初回）
    res_start = client.post(
        f"/api/mock-exams/{exam_id}/attempts",
        json={"section_key": "main", "individual": True, "retake": False},
        headers=HEADERS,
    )
    assert res_start.status_code == 200
    attempt = res_start.json()
    assert attempt["finished_at"] is None
    assert attempt["score_summary"] is None

    # Blank IDs
    b1_id = attempt["units"][0]["question"]["blanks"][0]["blank_id"]
    b3_id = attempt["units"][1]["question"]["blanks"][0]["blank_id"]

    # 2. 回答を保存して提出（終了）
    answers = {
        "0": {str(b1_id): "正解"},  # 穴埋め
        "1": {str(b3_id): "記述の回答"},  # 記述式
    }
    res_finish = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": answers},
        headers=HEADERS,
    )
    assert res_finish.status_code == 200
    finished_attempt = res_finish.json()
    assert finished_attempt["finished_at"] is not None

    review = finished_attempt["review"]
    assert len(review) == 2
    assert any(r["blank_id"] == b1_id for entry in review for r in entry["results"])
    b3_res = next(r for entry in review for r in entry["results"] if r["blank_id"] == b3_id)
    # 記述は self-assessment 対象で None
    assert b3_res["is_correct"] is None

    # スコアサマリー
    summary = finished_attempt["score_summary"]
    assert summary is not None
    assert summary["total_items"] == 2
    assert summary["is_all_graded"] is False

    # 3. 記述問題の自己採点を更新（○ 合っていた）
    res_self = client.put(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/self-assessment",
        json={"unit_index": 1, "blank_id": b3_id, "is_correct": True},
        headers=HEADERS,
    )
    assert res_self.status_code == 200
    updated_attempt = res_self.json()
    b3_updated = next(
        r for entry in updated_attempt["review"] for r in entry["results"] if r["blank_id"] == b3_id
    )
    assert b3_updated["is_correct"] is True

    # スコアサマリーが更新されていることを確認
    updated_summary = updated_attempt["score_summary"]
    assert updated_summary["is_all_graded"] is True

    # 4. retake=False で再度取得を試みると前回の完了状態が返る
    res_same = client.post(
        f"/api/mock-exams/{exam_id}/attempts",
        json={"section_key": "main", "individual": True, "retake": False},
        headers=HEADERS,
    )
    assert res_same.status_code == 200
    assert res_same.json()["finished_at"] is not None

    # 5. retake=True でリテイク（再受験）
    res_retake = client.post(
        f"/api/mock-exams/{exam_id}/attempts",
        json={"section_key": "main", "individual": True, "retake": True},
        headers=HEADERS,
    )
    assert res_retake.status_code == 200
    retaken = res_retake.json()
    assert retaken["finished_at"] is None
    assert retaken["answers"] == {}
    assert retaken["score_summary"] is None
    assert retaken["review"] == []

    # 6. 個人採点モードの模試は individual 未指定でも retake=True でリセット・保存できる
    res_start2 = client.post(
        f"/api/mock-exams/{exam_id}/attempts",
        json={"section_key": "main"},
        headers=HEADERS,
    )
    assert res_start2.status_code == 200
    att2 = res_start2.json()
    res_finish2 = client.post(
        f"/api/me/mock-exam-attempts/{att2['attempt_id']}/finish",
        json={"version": att2["version"], "answers": answers},
        headers=HEADERS,
    )
    assert res_finish2.status_code == 200
    assert res_finish2.json()["finished_at"] is not None

    res_retake2 = client.post(
        f"/api/mock-exams/{exam_id}/attempts",
        json={"section_key": "main", "retake": True},
        headers=HEADERS,
    )
    assert res_retake2.status_code == 200
    retaken2 = res_retake2.json()
    assert retaken2["finished_at"] is None
    assert retaken2["answers"] == {}
    assert retaken2["score_summary"] is None
    assert retaken2["review"] == []

    res_save2 = client.put(
        f"/api/me/mock-exam-attempts/{retaken2['attempt_id']}",
        json={"version": retaken2["version"], "answers": {"0": {str(b1_id): "正解"}}},
        headers=HEADERS,
    )
    assert res_save2.status_code == 200
    assert res_save2.json()["answers"] == {"0": {str(b1_id): "正解"}}
