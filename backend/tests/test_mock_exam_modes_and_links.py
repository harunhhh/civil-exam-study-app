"""個人学習の分離と、お知らせから模試を開く経路を架空DBで確認する。"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish, start
from test_mock_exam_reviewers import switch

from app.models import AnnouncementCheck, AnswerLog, User


def test_individual_mode_keeps_pairs_but_excludes_peer_notifications(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    pair = publish(client, exam, [{"examinee_user_id": 2, "reviewer_user_id": 4}])
    path = f"/api/admin/mock-exams/{exam['mock_exam_id']}/reviewer-assignments"
    response = client.put(
        path,
        json={
            "expected_updated_at": pair["updated_at"],
            "assignments": [],
            "grading_mode": "individual",
            "is_published": True,
            "admin_fallback": True,
        },
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    assert response.json()["grading_mode"] == "individual"
    assert (
        next(p for p in response.json()["examinees"] if p["user_id"] == 2)["reviewer"]["user_id"]
        == 4
    )
    switch(client, "learner")
    attempt = start(client, exam)
    assert attempt["grading_mode"] == "individual" and attempt["review"] == []
    assert "correct_answer" not in str(attempt)
    done = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": {"0": {"3": "自分の記述"}}},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    assert done.json()["review"][0]["results"][0]["correct_answer"]
    assert done.json()["review"][0]["results"][0]["is_correct"] is None
    with Session(engine) as db:
        log = db.scalar(select(AnswerLog))
        assert log.mock_exam_id is None and log.is_correct is None
        # 架空のペア採点者として実際にログインして通知先を検証する。
        db.get(User, 4).password_hash = db.get(User, 2).password_hash
        db.commit()
    switch(client, "admin")
    # 個人模試を終了しただけでは管理者の採点待ちには入らない（明示的な採点依頼後に1件になる）。
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 0
    assert client.get("/api/peer-reviews/assigned").json()["items"] == []
    switch(client, "learner")
    req = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/review-request",
        json={"version": done.json()["version"]},
        headers=HEADERS,
    )
    assert req.status_code == 200, req.text
    with Session(engine) as db:
        from app.models import MockExamAttempt

        req_log_id = db.get(MockExamAttempt, attempt["attempt_id"]).state["grading_request"][
            "answer_log_ids"
        ][0]
    switch(client, "admin")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 1
    admin_items = client.get("/api/peer-reviews/assigned").json()["items"]
    assert len(admin_items) == 1
    assert admin_items[0]["answer_log_id"] == req_log_id
    assert admin_items[0]["mock_exam_id"] is None and admin_items[0]["can_review"]
    # 保存済みのペアがあっても、個人学習の答えは学習者採点者に通知しない。
    switch(client, "reviewer")
    assert client.get("/api/peer-reviews/pending-count").json()["pending_count"] == 0
    assert client.get("/api/peer-reviews/assigned").json()["items"] == []
    switch(client, "admin")
    settings = client.get(path).json()
    assert (
        client.put(
            path,
            json={
                "expected_updated_at": settings["updated_at"],
                "grading_mode": "peer",
                "assignments": [],
            },
            headers=HEADERS,
        ).status_code
        == 200
    )
    switch(client, "learner")
    assert (
        client.get(f"/api/me/mock-exam-attempts/{attempt['attempt_id']}").json()["grading_mode"]
        == "individual"
    )


def test_mock_notice_links_to_selected_exam_and_checks_after_finish(database_api):
    client, engine, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    notice = client.post(
        "/api/admin/announcements",
        json={
            "title": "模試のお知らせ",
            "content": "指定の模試を解いてください",
            "target_audience": "learners",
            "mock_exam_id": exam["mock_exam_id"],
        },
        headers=HEADERS,
    )
    assert notice.status_code == 201, notice.text
    data = notice.json()
    assert data["mock_exam_id"] == exam["mock_exam_id"] and data["mock_exam_title"] == exam["title"]
    assert data["question_ids"] == []
    switch(client, "learner")
    listing = client.get("/api/announcements").json()["items"]
    assert listing[0]["mock_exam_id"] == exam["mock_exam_id"] and not listing[0]["checked"]
    attempt = start(client, {"mock_exam_id": listing[0]["mock_exams"][0]["delivery_exam_id"]})
    done = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": {}},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    assert client.get("/api/announcements").json()["items"][0]["checked"] is True
    with Session(engine) as db:
        check = db.get(AnnouncementCheck, (data["announcement_id"], 2))
        assert check.check_method == "auto"
        assert db.scalar(select(func.count()).select_from(AnnouncementCheck)) == 1


def test_unpublished_mock_or_mixed_link_is_rejected(database_api):
    client, _, exam, _ = exam_with_subquestions(database_api)
    notice = {"title": "架空", "content": "架空", "mock_exam_id": exam["mock_exam_id"]}
    assert client.post("/api/admin/announcements", json=notice, headers=HEADERS).status_code == 422
    publish(client, exam)
    assert (
        client.post(
            "/api/admin/announcements", json={**notice, "question_ids": [3]}, headers=HEADERS
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/admin/announcements", json={**notice, "mock_exam_id": 999999}, headers=HEADERS
        ).status_code
        == 422
    )


def test_whole_year_can_be_linked_and_mock_has_no_fifty_question_cap(database_api):
    from test_mock_exam_builder import setup

    from app.models import Blank, Question

    client, engine = setup(database_api)
    ids = list(range(101, 161))
    with Session(engine) as db:
        db.add_all(
            [
                Question(question_id=qid, grade=2, year=2026, number=qid, text="架空の年度問題")
                for qid in ids
            ]
        )
        db.flush()
        db.add_all(
            [
                Blank(blank_id=1000 + qid, question_id=qid, label="イ", correct_answer="架空")
                for qid in ids
            ]
        )
        db.commit()
    notice = client.post(
        "/api/admin/announcements",
        json={"title": "年度全体", "content": "架空の年度問題を全問", "question_ids": ids},
        headers=HEADERS,
    )
    assert notice.status_code == 201, notice.text
    assert notice.json()["question_ids"] == ids
    mock = client.post(
        "/api/admin/mock-exams",
        json={
            "title": "60問の模試",
            "grade": "2",
            "time_limit_minutes": 135,
            "sections": [
                {
                    "key": "main",
                    "time_limit_minutes": 135,
                    "items": [{"question_id": qid} for qid in ids],
                }
            ],
        },
        headers=HEADERS,
    )
    assert mock.status_code == 201, mock.text
    assert len(mock.json()["sections"][0]["items"]) == 60
    switch(client, "learner")
    started = client.post(
        f"/api/announcements/{notice.json()['announcement_id']}/practice", headers=HEADERS
    )
    assert started.status_code == 200, started.text
    assert len(started.json()["questions"]) == 60


def test_multiple_mocks_preserve_order_and_check_only_after_all_finished(database_api):
    client, _, first, payload = exam_with_subquestions(database_api)
    second = client.post(
        "/api/admin/mock-exams", json={**payload, "title": "2つ目の模試"}, headers=HEADERS
    ).json()
    publish(client, first)
    publish(client, second)
    ids = [second["mock_exam_id"], first["mock_exam_id"]]
    response = client.post(
        "/api/admin/announcements",
        json={"title": "複数の模試", "content": "すべて受験", "mock_exam_ids": ids},
        headers=HEADERS,
    )
    assert response.status_code == 201, response.text
    notice = response.json()
    assert notice["mock_exam_ids"] == ids
    assert [exam["mock_exam_id"] for exam in notice["mock_exams"]] == ids
    assert notice["mock_exam_id"] == ids[0]  # 旧クライアント向けの先頭リンクも保持
    deliveries = {
        row["mock_exam_id"]: {"mock_exam_id": row["delivery_exam_id"]}
        for row in notice["mock_exams"]
    }
    switch(client, "learner")
    attempt = start(client, deliveries[first["mock_exam_id"]])
    assert (
        client.post(
            f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
            json={"version": attempt["version"], "answers": {}},
            headers=HEADERS,
        ).status_code
        == 200
    )
    assert client.get("/api/announcements").json()["items"][0]["checked"] is False
    attempt = start(client, deliveries[second["mock_exam_id"]])
    assert (
        client.post(
            f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
            json={"version": attempt["version"], "answers": {}},
            headers=HEADERS,
        ).status_code
        == 200
    )
    assert client.get("/api/announcements").json()["items"][0]["checked"] is True
    switch(client, "admin")
    current = client.get("/api/admin/announcements").json()["items"][0]
    assert (
        client.delete(
            f"/api/admin/announcements/{notice['announcement_id']}?version={current['version']}",
            headers=HEADERS,
        ).status_code
        == 204
    )
    deleted = client.get("/api/admin/announcements?deleted=true").json()["items"][0]
    restored = client.post(
        f"/api/admin/announcements/{notice['announcement_id']}/restore",
        json={"version": deleted["version"]},
        headers=HEADERS,
    )
    assert restored.status_code == 200, restored.text
    assert restored.json()["mock_exam_ids"] == ids
