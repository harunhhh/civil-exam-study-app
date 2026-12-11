import pytest
from conftest import login_as
from pydantic import ValidationError

from app.schemas.questions import QuestionInput


def payload():
    return {
        "grade": 2,
        "year": 2023,
        "number": 1,
        "field_id": 1,
        "text": "架空の{{イ}}と{{ロ}}。",
        "blanks": [{"label": "イ", "correct_answer": "架空正答"}],
    }


def test_missing_blank_is_named():
    with pytest.raises(ValidationError) as error:
        QuestionInput.model_validate(payload())
    assert "ロ" in str(error.value) and "空欄一覧に追加" in str(error.value)


def test_duplicate_blank_is_named():
    data = payload()
    data["blanks"] *= 2
    with pytest.raises(ValidationError) as error:
        QuestionInput.model_validate(data)
    assert "イ" in str(error.value) and "重複" in str(error.value)


@pytest.mark.parametrize("setting,key", [("formats", "1"), ("blank_formats", "イ")])
def test_edit_to_choice_accepts_editor_format_and_retains_validation(setting, key):
    from app.schemas.import_workspace import RegisterCandidate

    data = payload()
    data["year"] = 2012
    data["text"] = "次の問いに答えなさい。"
    data["sub_questions"] = [{"number": 1, "text": "適切な{{イ}}を選びなさい。"}]
    data["editor_state"] = {setting: {key: "choice"}}
    data["blanks"][0].update(sub_question_number=1, choices=["架空正答", "別の選択肢"])
    registered = RegisterCandidate.model_validate({"question": data, "expected_id": 164})
    assert registered.question.question_type == "fill_in"
    assert registered.question.editor_state[setting][key] == "choice"
    assert registered.question.blanks[0].choices == ["架空正答", "別の選択肢"]

    data["blanks"][0]["choices"] = ["別の選択肢", "第三の選択肢"]
    with pytest.raises(ValidationError, match="正答を含め"):
        RegisterCandidate.model_validate({"question": data})
    data["blanks"][0]["choices"] = ["架空正答", "架空正答"]
    with pytest.raises(ValidationError, match="重複"):
        RegisterCandidate.model_validate({"question": data})


def test_api_returns_actionable_message_instead_of_generic_422(database_api):
    client, _ = database_api
    login_as(client)
    # 入力の確認は保存の前に行うので、問題が無くても案内が返る
    response = client.put(
        "/api/admin/questions/1", json=payload(), headers={"Origin": "http://testserver"}
    )
    assert response.status_code == 422
    assert "ロ" in response.json()["detail"] and "空欄一覧に追加" in response.json()["detail"]
    data = payload()
    data["blanks"][0]["correct_answer"] = ""
    response = client.put(
        "/api/admin/questions/1", json=data, headers={"Origin": "http://testserver"}
    )
    assert response.status_code == 422
    assert "ロ" in response.json()["detail"] and "空欄一覧に追加" in response.json()["detail"]
