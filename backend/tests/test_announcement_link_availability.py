"""リンクの表示可否を実APIとテスト専用SQLiteで確認する。"""

from datetime import UTC, datetime

from sqlalchemy.orm import Session
from test_first_exam_mock_connection import fixture
from test_mock_exam_flow import HEADERS
from test_mock_exam_reviewers import switch

from app.models import FirstExamQuestion, MockExam


def test_deleted_primary_question_keeps_admin_selection_but_disables_practice(database_api):
    client, engine, _, _ = fixture(database_api)
    created = client.post(
        '/api/admin/announcements',
        json={'title': '一次リンク', 'content': '確認', 'first_exam_question_ids': [1]},
        headers=HEADERS,
    )
    assert created.status_code == 201, created.text
    notice = created.json()
    assert notice['practice_available'] is True
    assert notice['practice_unavailable_reason'] is None
    with Session(engine) as db:
        db.get(FirstExamQuestion, 1).deleted_at = datetime.now(UTC)
        db.commit()
    switch(client, 'learner')
    row = client.get('/api/announcements').json()['items'][0]
    assert row['first_exam_question_ids'] == [1]
    assert row['practice_available'] is False
    # 解けないときは、学習者に見せる理由も返す
    assert row['practice_unavailable_reason'] == 'リンクした問題の一部が削除されています'
    assert client.post(f"/api/announcements/{notice['announcement_id']}/practice", headers=HEADERS).status_code == 409


def test_unpublished_mock_has_no_learner_link_but_admin_can_repair_it(database_api):
    client, engine, _, _ = fixture(database_api)
    with Session(engine) as db:
        now = datetime.now(UTC)
        exam = MockExam(title='公開試験', grade='2', is_published=True, created_at=now, updated_at=now)
        db.add(exam)
        db.commit()
        exam_id = exam.mock_exam_id
    created = client.post(
        '/api/admin/announcements',
        json={'title': '模擬リンク', 'content': '確認', 'mock_exam_ids': [exam_id]},
        headers=HEADERS,
    )
    assert created.status_code == 201, created.text
    with Session(engine) as db:
        db.get(MockExam, exam_id).is_published = False
        db.commit()
    switch(client, 'learner')
    row = client.get('/api/announcements').json()['items'][0]
    assert row['mock_exams'] == [] and row['mock_exam_ids'] == [] and row['mock_exam_id'] is None
    switch(client, 'admin')
    row = client.get('/api/admin/announcements').json()['items'][0]
    assert row['mock_exam_ids'] == [exam_id]


def test_mixed_grade_primary_link_returns_reason(database_api):
    client, engine, _, _ = fixture(database_api)
    with Session(engine) as db:
        db.add(
            FirstExamQuestion(
                id=2,
                grade=2,
                year=2026,
                period="後期",
                number=1,
                text="架空の1級の問題",
                choice_1="A",
                choice_2="B",
                choice_3="C",
                choice_4="D",
                correct_choice=1,
            )
        )
        db.commit()
    created = client.post(
        '/api/admin/announcements',
        json={'title': '級が混ざる', 'content': '確認', 'first_exam_question_ids': [1, 2]},
        headers=HEADERS,
    )
    assert created.status_code == 201, created.text
    # 作るときは同じ級しか選べないが、あとから問題の級を直すと混ざる
    with Session(engine) as db:
        question = db.get(FirstExamQuestion, 2)
        question.grade, question.period = 1, "A"
        db.commit()
    switch(client, 'learner')
    row = client.get('/api/announcements').json()['items'][0]
    assert row['practice_available'] is False
    assert row['practice_unavailable_reason'] == '1級と2級の問題が混ざっています'
