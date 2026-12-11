from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy.orm import Session

from app.models import Blank, Field, FirstExamQuestion, Question

HEADERS = {"Origin": "http://testserver"}


def test_report_owner_permissions_resolve_and_deleted_question(database_api):
    client, engine = database_api
    with Session(engine) as db:
        db.add(Field(field_id=1, name="架空", display_order=1))
        db.flush()
        db.add(Question(question_id=1, field_id=1, grade=2, year=2023, number=1, text="架空{{イ}}"))
        db.flush()
        db.add(Blank(blank_id=1, question_id=1, label="イ", correct_answer="架空"))
        db.commit()
    login_as(client, "learner")
    response = client.post(
        "/api/reports",
        json={"question_id": 1, "blank_id": 1, "content": "架空の修正依頼"},
        headers=HEADERS,
    )
    assert response.status_code == 201
    report_id = response.json()["report_id"]
    assert response.json()["user_id"] == 2 and "空欄 イ" in response.json()["content"]
    assert client.get("/api/admin/reports").status_code == 403
    with Session(engine) as db:
        db.get(Question, 1).deleted_at = datetime.now(UTC)
        db.commit()
    assert (
        client.post(
            "/api/reports", json={"question_id": 1, "content": "架空"}, headers=HEADERS
        ).status_code
        == 404
    )
    login_as(client)
    reports = client.get("/api/admin/reports?status=open").json()
    assert reports["total"] == 1 and reports["items"][0]["question_deleted"]
    assert (
        client.patch(
            f"/api/admin/reports/{report_id}", json={"status": "resolved"}, headers=HEADERS
        ).status_code
        == 200
    )
    assert client.get("/api/admin/reports?status=open").json()["total"] == 0
    assert (
        client.patch(
            f"/api/admin/reports/{report_id}", json={"status": "open"}, headers=HEADERS
        ).status_code
        == 422
    )


def test_report_first_exam_question(database_api):
    client, engine = database_api
    with Session(engine) as db:
        db.add(Field(field_id=1, name="土工", display_order=1))
        db.flush()
        first_q = FirstExamQuestion(
            id=10,
            grade=2,
            year=2024,
            period="前期",
            number=1,
            field_id=1,
            text="盛土の締固めに関する記述として、最も不適当なものはどれか。",
            choice_1="選択肢1",
            choice_2="選択肢2",
            choice_3="選択肢3",
            choice_4="選択肢4",
            correct_choice=2,
        )
        db.add(first_q)
        db.commit()

    login_as(client, "learner")
    # 1次試験の報告を送信（blank_id なし、exam_type: "first"）
    response = client.post(
        "/api/reports",
        json={
            "question_id": 10,
            "exam_type": "first",
            "content": "選択肢2の解説に誤記があります。",
        },
        headers=HEADERS,
    )
    assert response.status_code == 201
    data = response.json()
    assert data["question_id"] == 10
    assert data["first_exam_question_id"] == 10
    assert data["exam_type"] == "first"
    assert data["content"] == "選択肢2の解説に誤記があります。"
    report_id = data["report_id"]

    # 管理者で一覧を確認
    login_as(client)
    reports = client.get("/api/admin/reports?status=open").json()
    assert reports["total"] == 1
    assert reports["items"][0]["first_exam_question_id"] == 10
    assert reports["items"][0]["exam_type"] == "first"
    assert not reports["items"][0]["question_deleted"]

    # 解決前に学習者で一般公開用open一覧を確認
    login_as(client, "learner")
    open_reports = client.get("/api/reports/open").json()
    assert len(open_reports) == 1
    assert open_reports[0]["report_id"] == report_id
    assert open_reports[0]["reporter_name"] is None
    assert "令和6年" in open_reports[0]["question_title"]

    # 解決済みに更新（管理者）
    login_as(client)
    patch_res = client.patch(
        f"/api/admin/reports/{report_id}", json={"status": "resolved"}, headers=HEADERS
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "resolved"
    assert patch_res.json()["exam_type"] == "first"

    # 解決後は open 一覧から消える
    login_as(client, "learner")
    open_after = client.get("/api/reports/open").json()
    assert len(open_after) == 0

    # 定型文お知らせが作成されていることを確認
    announcements = client.get("/api/announcements").json()
    assert any(
        "ご報告いただいた問題（令和6年 第1問）の表記・解説を修正しました。" in a["content"]
        for a in announcements["items"]
    )
