"""採点待ち一覧の回答者ごとの件数は、表示中の20件ではなく条件に合うすべてで数える。"""

from conftest import own_feedback
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish, start
from test_mock_exam_reviewers import switch


def test_assigned_reviews_return_learner_totals_and_filter_by_learner(database_api):
    client, _, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    path = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}"
    saved = client.put(
        path,
        json={"version": attempt["version"], "answers": {"0": {"3": "自分の記述"}}},
        headers=HEADERS,
    ).json()
    done = client.post(
        path + "/finish",
        json={"version": saved["version"], "answers": saved["answers"]},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text

    switch(client, "admin")
    page = client.get("/api/peer-reviews/assigned", params={"per_page": 1}).json()
    learner_id = page["items"][0]["learner_user_id"]
    assert page["learner_totals"] == [
        {
            "learner_user_id": learner_id,
            "learner_name": page["items"][0]["learner_name"],
            "total": 1,
            "pending_count": 1,
        }
    ]
    mine = client.get("/api/peer-reviews/assigned", params={"learner_user_id": learner_id})
    assert [row["learner_user_id"] for row in mine.json()["items"]] == [learner_id]
    other = client.get("/api/peer-reviews/assigned", params={"learner_user_id": 999}).json()
    assert other["items"] == [] and other["total"] == 0
    # 回答者で絞っても、回答者ごとの件数は絞る前の数のまま（選び直せるように）
    assert other["learner_totals"] == page["learner_totals"]
    reviewed = client.get("/api/peer-reviews/assigned", params={"status": "reviewed"}).json()
    assert reviewed["learner_totals"] == []


def test_feedback_shows_when_the_reviewed_answer_was_made(database_api):
    client, _, exam, _ = exam_with_subquestions(database_api)
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    path = f"/api/me/mock-exam-attempts/{attempt['attempt_id']}"
    saved = client.put(
        path,
        json={"version": attempt["version"], "answers": {"0": {"3": "自分の記述"}}},
        headers=HEADERS,
    ).json()
    client.post(
        path + "/finish",
        json={"version": saved["version"], "answers": saved["answers"]},
        headers=HEADERS,
    )
    switch(client, "admin")
    row = client.get("/api/peer-reviews/assigned").json()["items"][0]
    reviewed = client.post(
        "/api/peer-reviews",
        json={
            "answer_log_id": row["answer_log_id"],
            "mock_exam_id": row["mock_exam_id"],
            "is_correct": True,
            "comment": "よくできました",
        },
        headers=HEADERS,
    )
    assert reviewed.status_code == 200, reviewed.text
    switch(client, "learner")
    feedback = own_feedback(client)[0]
    # どの時点の解答への採点かを、学習者が見られる
    assert feedback["answered_at"]
    assert feedback["answered_at"] <= feedback["reviewed_at"]
