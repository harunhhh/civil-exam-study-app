"""問題を選ぶ画面向けに、問題一覧を条件で絞り込んで読めることを確かめる。"""

from sqlalchemy.orm import Session
from test_mock_exam_builder import setup

from app.models import BlankImage, FirstExamQuestion


def first_question(id, grade, year, number, text, field_id=None, explanation=None, period="前期"):
    return FirstExamQuestion(
        id=id,
        grade=grade,
        year=year,
        period=period,
        number=number,
        field_id=field_id,
        text=text,
        choice_1="架空A",
        choice_2="架空B",
        choice_3="架空C",
        choice_4="架空D_100%",
        correct_choice=1,
        explanation=explanation,
    )


def fixture(database_api):
    client, engine = setup(database_api)
    with Session(engine) as db:
        db.add_all(
            [
                first_question(1, 2, 2026, 1, "架空の土工", field_id=1, explanation="解説"),
                first_question(2, 2, 2025, 2, "架空のコンクリート", explanation="  "),
                first_question(3, 1, 2026, 3, "架空の安全管理", field_id=2, period="A"),
                first_question(4, 1, 2026, 3, "架空の施工計画", period="B"),
            ]
        )
        db.commit()
    return client


def ids(response, key="question_id"):
    assert response.status_code == 200, response.text
    return sorted(item[key] for item in response.json()["items"])


def test_second_records_are_filtered_by_condition(database_api):
    client = fixture(database_api)
    url = "/api/admin/import-workspace/records"
    assert ids(client.get(url)) == [1, 2]
    assert ids(client.get(url, params={"year": 2024})) == [2]
    assert ids(client.get(url, params={"grade": 1})) == []
    assert ids(client.get(url, params={"field_id": 1, "grade": 2})) == [1]
    assert ids(client.get(url, params={"ids": [2, 99]})) == [2]
    assert ids(client.get(url, params={"q": "架空"})) == [1, 2]
    assert ids(client.get(url, params={"q": "存在しない"})) == []
    assert ids(client.get(url, params={"question_type": ["fill_in", "short_answer"]})) == [1, 2]
    assert ids(client.get(url, params={"question_type": "short_answer"})) == []
    assert client.get(url, params={"grade": 3}).status_code == 422

    # 解説画像のみの空欄がある場合も「解説あり」として判定される
    assert ids(client.get(url, params={"has_explanation": True})) == []
    assert ids(client.get(url, params={"has_explanation": False})) == [1, 2]
    _, engine = database_api
    with Session(engine) as db:
        db.add(BlankImage(blank_id=1, image_path="images/exp1.png", purpose="explanation"))
        db.commit()
    assert ids(client.get(url, params={"has_explanation": True})) == [1]
    assert ids(client.get(url, params={"has_explanation": False})) == [2]


def test_first_sources_are_filtered_by_condition(database_api):
    client = fixture(database_api)
    url = "/api/admin/mock-exams/first-question-sources"
    assert ids(client.get(url)) == [1, 2, 3, 4]
    assert ids(client.get(url, params={"grade": 2})) == [1, 2]
    assert ids(client.get(url, params={"grade": 2, "year": 2025})) == [2]
    assert ids(client.get(url, params={"field_id": 2})) == [3]
    # 区分は、1級は A・B、2級は 前期・後期
    assert ids(client.get(url, params={"grade": 1, "period": "A"})) == [3]
    assert ids(client.get(url, params={"grade": 1, "period": "B"})) == [4]
    assert ids(client.get(url, params={"grade": 2, "period": "前期"})) == [1, 2]
    assert ids(client.get(url, params={"grade": 2, "period": "後期"})) == []
    # 空白だけの解説は「解説なし」として扱う
    assert ids(client.get(url, params={"has_explanation": True})) == [1]
    assert ids(client.get(url, params={"has_explanation": False})) == [2, 3, 4]
    # 問題文と選択肢を検索し、% や _ は文字として扱う
    assert ids(client.get(url, params={"q": "コンクリート"})) == [2]
    assert ids(client.get(url, params={"q": "D_100%"})) == [1, 2, 3, 4]
    assert ids(client.get(url, params={"q": "D%"})) == []
    assert ids(client.get(url, params={"ids": [3, 1]})) == [1, 3]


def test_record_years_list_each_stage_and_grade(database_api):
    client = fixture(database_api)
    response = client.get("/api/admin/import-workspace/record-years")
    assert response.status_code == 200
    assert response.json() == {
        "first": {"1": [2026], "2": [2026, 2025]},
        "second": {"1": [], "2": [2024, 2023]},
    }
