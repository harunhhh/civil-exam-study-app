"""全解答の問題別採点・任意コメント・本人通知と既存採点の連動。"""

from conftest import confirm_delivery, confirm_feedback_of, feedback_counts, own_feedback
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_mock_exam_flow import HEADERS, exam_with_subquestions, publish, start
from test_mock_exam_reviewers import switch

from app.models import AnswerLog, MockQuestionFeedback, PeerReview


def submitted_exam(database_api, separate_subquestions=False):
    client, engine, exam, payload = exam_with_subquestions(database_api)
    payload["sections"][0]["items"] = (
        [{"question_id": 3, "sub_question_number": 1}, {"question_id": 3, "sub_question_number": 2}]
        if separate_subquestions
        else [{"question_id": 1}, {"question_id": 3}, {"experience_format_id": 1}]
    )
    response = client.put(
        f"/api/admin/mock-exams/{exam['mock_exam_id']}",
        json={**payload, "expected_updated_at": exam["updated_at"]},
        headers=HEADERS,
    )
    assert response.status_code == 200, response.text
    exam = response.json()
    publish(client, exam)
    switch(client, "learner")
    attempt = start(client, exam)
    answers = {}
    for index, unit in enumerate(attempt["units"]):
        if unit["kind"] == "question":
            answers[str(index)] = {
                str(blank["blank_id"]): "架空正答"
                if unit["question"]["question_id"] == 1
                else "記述した回答"
                for blank in unit["question"]["blanks"]
            }
        else:
            answers[str(index)] = {"0": "経験した工事"}
    done = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": answers},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    switch(client, "admin")
    path = f"/api/admin/mock-exams/{exam['mock_exam_id']}/results/2"
    return client, engine, exam, path


def feedback_payload(data, exam_id):
    return {
        "items": [
            {
                "attempt_id": part["attempt_id"],
                "unit_index": unit["unit_index"],
                "comment": "用語の根拠も確認しましょう。" if unit["grading_items"] else "",
                "expected_reviewed_at": unit["feedback"]["reviewed_at"]
                if unit["feedback"]
                else None,
                "grades": [
                    {
                        "answer_log_id": grade["answer_log_id"],
                        "experience_answer_id": grade["experience_answer_id"],
                        "mock_exam_id": exam_id,
                        "is_correct": True,
                        "check_version": True,
                        "expected_reviewed_at": grade["reviewed_at"],
                    }
                    for grade in unit["grading_items"]
                ],
            }
            for part in data["sections"]
            for unit in part["units"]
        ]
    }


def test_all_problem_types_group_subquestions_and_send_optional_feedback_once(database_api):
    client, engine, exam, path = submitted_exam(database_api)
    data = client.get(path).json()
    units = data["sections"][0]["units"]
    assert len(units) == 3 and len(units[1]["answers"]) == 2
    assert units[0]["answers"][0]["is_correct"] is True
    assert not units[0]["grading_items"] and len(units[1]["grading_items"]) == 2
    body = feedback_payload(data, exam["mock_exam_id"])
    sent = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert sent.status_code == 200, sent.text
    assert sent.json() == {"sent_count": 3, "updated_count": 3}
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(MockQuestionFeedback)) == 3
        assert all(row.question_feedback_id for row in db.scalars(select(PeerReview)))
        assert all(row.is_correct is True for row in db.scalars(select(AnswerLog)))
    switch(client, "learner")
    assert feedback_counts(client) == {"total": 3, "unread_count": 3}
    rows = own_feedback(client)
    assert all(row["feedback_kind"] == "question" for row in rows)
    assert any(row["comment"] is None for row in rows)
    # 3問は1回の送信なので、まとめて確認する
    assert confirm_feedback_of(client, rows[0]).status_code == 200
    assert feedback_counts(client)["unread_count"] == 0
    assert client.get(path).status_code == 403
    switch(client, "admin")
    assert confirm_delivery(client, rows[0]["delivery_id"], rows).status_code == 404
    repeat = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert repeat.status_code == 200 and repeat.json()["updated_count"] == 0


def test_legacy_regrade_updates_question_feedback_without_duplicate_notification(database_api):
    client, _, exam, path = submitted_exam(database_api)
    initial = client.get(path).json()
    assert (
        client.post(
            path + "/feedback",
            json=feedback_payload(initial, exam["mock_exam_id"]),
            headers=HEADERS,
        ).status_code
        == 200
    )
    current = client.get(path).json()["sections"][0]["units"][1]
    old_time = current["feedback"]["reviewed_at"]
    switch(client, "learner")
    before = own_feedback(client)
    owner = next(row for row in before if row["feedback_id"] == current["feedback"]["feedback_id"])
    assert owner["reviewed_at"] == old_time
    assert confirm_feedback_of(client, owner).status_code == 200
    switch(client, "admin")
    grades = [
        {
            "answer_log_id": grade["answer_log_id"],
            "mock_exam_id": exam["mock_exam_id"],
            "is_correct": False,
            "comment": "具体的な説明を補足してください。",
            "check_version": True,
            "expected_reviewed_at": grade["reviewed_at"],
        }
        for grade in current["grading_items"]
    ]
    result = client.post("/api/peer-reviews/batch", json={"reviews": grades}, headers=HEADERS)
    assert result.status_code == 200, result.text
    switch(client, "learner")
    # 再採点した1問だけが、もう一度未確認になる（同じ通知は増やさない）
    assert feedback_counts(client) == {"total": 3, "unread_count": 1}
    refreshed = next(
        row for row in own_feedback(client) if row["feedback_id"] == owner["feedback_id"]
    )
    assert refreshed["is_correct"] is False
    assert any("具体的" in answer["hint"] for answer in refreshed["learner_answer"])
    assert refreshed["comment"] == "用語の根拠も確認しましょう。"
    assert confirm_delivery(client, owner["delivery_id"], before).status_code == 409


def test_question_feedback_rolls_back_all_changes_on_later_conflict(database_api):
    client, engine, exam, path = submitted_exam(database_api)
    body = feedback_payload(client.get(path).json(), exam["mock_exam_id"])
    body["items"][1]["expected_reviewed_at"] = "2000-01-01T00:00:00Z"
    response = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert response.status_code == 409, response.text
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(MockQuestionFeedback)) == 0
        assert db.scalar(select(func.count()).select_from(PeerReview)) == 0


def test_separate_selected_subquestions_stay_separate_authored_questions(database_api):
    client, _, _, path = submitted_exam(database_api, True)
    units = client.get(path).json()["sections"][0]["units"]
    assert len(units) == 2 and [len(unit["answers"]) for unit in units] == [1, 1]


def test_only_admin_can_send_and_foreign_attempt_is_rejected(database_api):
    client, engine, exam, path = submitted_exam(database_api)
    body = feedback_payload(client.get(path).json(), exam["mock_exam_id"])
    switch(client, "learner")
    assert client.post(path + "/feedback", json=body, headers=HEADERS).status_code == 403
    switch(client, "admin")
    assert (
        client.post(
            f"/api/admin/mock-exams/{exam['mock_exam_id']}/results/3/feedback",
            json=body,
            headers=HEADERS,
        ).status_code
        == 404
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(MockQuestionFeedback)) == 0


def test_admin_can_comment_and_grade_own_submission(database_api):
    client, _engine, exam, _ = submitted_exam(database_api)
    attempt = start(client, exam)
    done = client.post(
        f"/api/me/mock-exam-attempts/{attempt['attempt_id']}/finish",
        json={"version": attempt["version"], "answers": {}},
        headers=HEADERS,
    )
    assert done.status_code == 200, done.text
    path = f"/api/admin/mock-exams/{exam['mock_exam_id']}/results/1"
    body = feedback_payload(client.get(path).json(), exam["mock_exam_id"])
    body["items"][0]["comment"] = "管理者本人の振り返り"
    sent = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert sent.status_code == 200, sent.text
    assert (
        client.get(path).json()["sections"][0]["units"][0]["feedback"]["comment"]
        == "管理者本人の振り返り"
    )


def test_duplicate_labels_keep_distinct_answer_identity_and_feedback(database_api):
    client, engine, exam, path = submitted_exam(database_api)

    with Session(engine) as db:
        # 提出時のラベルが同じケースを、受験スナップショットにも反映する。
        from app.models import MockExamAttempt

        attempt = db.scalar(select(MockExamAttempt).where(MockExamAttempt.user_id == 2))
        state = dict(attempt.state)
        import copy

        state = copy.deepcopy(state)
        for unit in state["units"]:
            if unit.get("question") and unit["question"]["question_id"] == 3:
                for blank in unit["question"]["blanks"]:
                    blank["label"] = "解答"
        attempt.state = state
        db.commit()
    data = client.get(path).json()
    unit = data["sections"][0]["units"][1]
    assert len(unit["answers"]) == len(unit["grading_items"]) == 2
    assert len({row["answer_log_id"] for row in unit["answers"]}) == 2
    body = feedback_payload(data, exam["mock_exam_id"])
    body["items"][1]["grades"][0]["is_correct"] = True
    body["items"][1]["grades"][1]["is_correct"] = False
    result = client.post(path + "/feedback", json=body, headers=HEADERS)
    assert result.status_code == 200, result.text
    with Session(engine) as db:
        feedback = db.scalar(
            select(MockQuestionFeedback).where(MockQuestionFeedback.unit_index == 1)
        )
        assert [answer["is_correct"] for answer in feedback.content["answers"]] == [True, False]
        assert sorted(feedback.content["review_map"].values()) == [[0], [1]]
