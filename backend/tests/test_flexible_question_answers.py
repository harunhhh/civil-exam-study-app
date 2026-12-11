import csv
import io
import json

from conftest import login_as
from sqlalchemy.orm import Session
from test_check_llm_csv import answer, question, write
from test_import_workspace import ORIGIN, png

from app.schemas.questions import QuestionInput
from scripts.check_llm_csv import ANSWER_COLUMNS, QUESTION_COLUMNS, check

pytest_plugins = ["test_import_workspace"]


def test_mixed_categories_and_blank_answers_survive_preview_and_save(workspace):
    client, _, folder = workspace
    questions = [
        question(0, "架空の前文"),
        question(1, "架空の{{イ}}"),
        question(2, "架空の記述", category="短文記述"),
    ]
    answers = [answer(1, "イ", ""), answer(2, "", "")]
    q = write(folder / "問題.csv", QUESTION_COLUMNS, questions)
    a = write(folder / "答え.csv", ANSWER_COLUMNS, answers)
    assert check([str(q), str(a)]).errors == []
    result = client.post(
        "/api/admin/import-workspace/csv-preview",
        files={"question_file": (q.name, q.read_bytes()), "answer_file": (a.name, a.read_bytes())},
        headers=ORIGIN,
    )
    assert result.status_code == 200, result.text
    candidate = result.json()["candidates"][0]
    assert candidate["question"]["editor_state"]["formats"] == {
        "0": "fill_in",
        "1": "fill_in",
        "2": "short_answer",
    }
    assert [blank["correct_answer"] for blank in candidate["question"]["blanks"]] == ["", ""]
    saved = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps({"question": candidate["question"], "expected_id": None})},
        headers=ORIGIN,
    )
    assert saved.status_code == 201, saved.text
    assert saved.json()["editor_state"]["formats"]["2"] == "short_answer"
    assert [blank["correct_answer"] for blank in saved.json()["blanks"]] == ["", ""]
    from scripts.import_llm_csv import run

    _, engine, _ = workspace
    with Session(engine) as db:
        run(db, [str(q), str(a)])
    after = client.get(f"/api/admin/questions/{saved.json()['question_id']}").json()
    assert after["editor_state"]["formats"]["2"] == "short_answer"
    assert [blank["correct_answer"] for blank in after["blanks"]] == ["", ""]


def test_alternative_images_keep_purpose_through_export_history_restore_and_results(workspace):
    from scripts.import_llm_csv import run

    client, engine, folder = workspace
    values = {
        "grade": 2,
        "year": 2026,
        "number": 9,
        "field_id": None,
        "text": "架空前文",
        "question_type": "short_answer",
        "exam_section": "required",
        "sub_questions": [{"number": 1, "text": "架空の記述"}],
        "blanks": [{"label": "解答", "correct_answer": "", "sub_question_number": 1}],
    }
    response = client.post(
        "/api/admin/import-workspace/register",
        data={
            "payload": json.dumps(
                {
                    "question": values,
                    "attachments": [
                        {"file_index": 0, "target_label": "解答"},
                        {"file_index": 0, "target_label": "解答", "purpose": "alternative"},
                    ],
                }
            )
        },
        files={"files": ("alternative.png", png(), "image/png")},
        headers=ORIGIN,
    )
    assert response.status_code == 201, response.text
    saved = response.json()
    qid = saved["question_id"]
    assert [image["purpose"] for image in saved["blanks"][0]["images"]] == [
        "explanation",
        "alternative",
    ]
    values = {key: value for key, value in saved.items() if key in QuestionInput.model_fields}
    for blank in values["blanks"]:
        blank.pop("explanation", None)
        blank["images"] = [
            {key: image[key] for key in ["label", "image_path", "purpose"]}
            for image in blank["images"]
        ]
    values["preserve_removed"] = True
    edited = client.put(f"/api/admin/questions/{qid}", json=values, headers=ORIGIN)
    assert edited.status_code == 200, edited.text
    exported = client.post(
        "/api/admin/import-workspace/csv-export",
        json={"candidates": [{"question": values}]},
        headers=ORIGIN,
    )
    assert exported.status_code == 200, exported.text
    row = next(csv.DictReader(io.StringIO(exported.json()["answer_csv"].lstrip("\ufeff"))))
    assert row["alternative_image_file"] == row["image_file"] != ""
    q = folder / "問題.csv"
    a = folder / "答え.csv"
    q.write_text(exported.json()["question_csv"], encoding="utf-8")
    a.write_text(exported.json()["answer_csv"], encoding="utf-8")
    with Session(engine) as db:
        run(db, [str(q), str(a)])
    after = client.get(f"/api/admin/questions/{qid}").json()
    assert [image["purpose"] for image in after["blanks"][0]["images"]] == [
        "explanation",
        "alternative",
    ]
    assert client.delete(f"/api/admin/questions/{qid}", headers=ORIGIN).status_code == 204
    restored = client.post(f"/api/admin/questions/{qid}/restore", headers=ORIGIN)
    assert restored.status_code == 200, restored.text
    assert [image["purpose"] for image in restored.json()["blanks"][0]["images"]] == [
        "explanation",
        "alternative",
    ]
    history = client.get(f"/api/admin/import-workspace/history/{qid}").json()
    assert all(
        revision["snapshot"]["blanks"][0]["images"][1]["purpose"] == "alternative"
        for revision in history
    )
    login_as(client, "learner")
    result = client.post(
        "/api/answers",
        json={
            "question_id": qid,
            "answers": [{"blank_id": after["blanks"][0]["blank_id"], "answer": ""}],
            "reveal_only": True,
        },
        headers=ORIGIN,
    )
    assert result.status_code == 200, result.text
    assert [image["purpose"] for image in result.json()["results"][0]["images"]] == [
        "explanation",
        "alternative",
    ]
    assert result.json()["results"][0]["is_correct"] is False
