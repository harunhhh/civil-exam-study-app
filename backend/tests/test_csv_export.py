import csv
import io
from copy import deepcopy

import pytest
from conftest import login_as
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_import_workspace import ORIGIN, preview

from app.models import Question

pytest_plugins = ["test_import_workspace"]


def rows(text):
    return list(csv.DictReader(io.StringIO(text.lstrip("\ufeff"))))


def export(client, candidates):
    return client.post(
        "/api/admin/import-workspace/csv-export",
        json={
            "candidates": [
                {key: item[key] for key in ["question", "explanations", "csv_source"]}
                for item in candidates
            ]
        },
        headers=ORIGIN,
    )


def reimport(client, result):
    return client.post(
        "/api/admin/import-workspace/csv-preview",
        files={
            "question_file": (result["question_filename"], result["question_csv"].encode("utf-8")),
            "answer_file": (result["answer_filename"], result["answer_csv"].encode("utf-8")),
        },
        headers=ORIGIN,
    )


@pytest.mark.parametrize("grade", [1, 2])
def test_export_pair_round_trip_and_no_database_changes(workspace, grade):
    client, engine, folder = workspace
    original = preview(client, grade).json()
    candidates = original["candidates"]
    result = export(client, candidates)
    assert result.status_code == 200, result.text
    data = result.json()
    assert data["question_count"] == len(candidates)
    assert data["answer_count"] == sum(len(item["question"]["blanks"]) for item in candidates)
    assert data["question_csv"].startswith("\ufeffgrade,")
    assert data["answer_filename"].endswith("_答え.csv")
    again = reimport(client, data)
    assert again.status_code == 200, again.text
    for before, after in zip(candidates, again.json()["candidates"], strict=True):
        before_q, after_q = dict(before["question"]), dict(after["question"])
        # 同じCSV組に小問形式の拡張があれば、従来の問題も形式を明示して返す。
        if "editor_state" not in before_q:
            after_q.pop("editor_state", None)
        assert before_q == after_q
        assert before["explanations"] == after["explanations"]
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Question)) == 0
    assert not list(folder.glob("images/*"))


def test_edits_quotes_newlines_metadata_and_multiple_image_references(workspace):
    client, _, _ = workspace
    candidate = preview(client).json()["candidates"][0]
    q = candidate["question"]
    q["text"] = '（ダミー）"引用",カンマ\n次の行'
    q["number"] = 99
    q["images"] = [{"image_path": "images/diagram.png"}, {"image_path": "images/table.png"}]
    blank = q["blanks"][0]
    label = blank["label"]
    blank["correct_answer"] = '架空の"正答",値'
    blank["alt_answers"] = ["架空の別解A", "架空の別解B"]
    blank["images"] = [{"image_path": "images/explanation.webp"}]
    candidate["explanations"][label] = '架空の"解説",文章\n次の行'
    candidate["csv_source"]["questions"][0]["checked_by"] = "架空の照合者"
    candidate["csv_source"]["questions"][0]["answer_sheet"] = "架空の用紙情報"
    candidate["csv_source"]["answers"][label]["source"] = "架空の答え出典"
    candidate["csv_source"]["answers"][label]["note"] = "架空の備考"
    result = export(client, [candidate])
    assert result.status_code == 200, result.text
    data = result.json()
    question = rows(data["question_csv"])[0]
    answer = rows(data["answer_csv"])[0]
    assert question["text"] == q["text"]
    assert question["checked_by"] == "架空の照合者"
    assert question["answer_sheet"] == "架空の用紙情報"
    assert question["image_file"] == "diagram.png｜table.png"
    assert answer["source"] == "架空の答え出典"
    assert answer["note"] == "架空の備考"
    assert answer["correct_answer"] == blank["correct_answer"]
    assert answer["explanation"] == candidate["explanations"][label]
    assert answer["image_file"] == "explanation.webp"
    again = reimport(client, data)
    assert again.status_code == 200, again.text
    imported = again.json()["candidates"][0]
    assert imported["question"]["number"] == 99
    assert imported["question"]["blanks"][0]["correct_answer"] == blank["correct_answer"]
    assert imported["explanations"][label] == candidate["explanations"][label]


def test_manual_short_answer_can_export_and_preserves_answer_count(workspace):
    client, _, _ = workspace
    candidate = preview(client).json()["candidates"][0]
    candidate["csv_source"] = None
    q = candidate["question"]
    q.update(question_type="short_answer", text="架空の記述問題", sub_questions=[])
    q["blanks"] = [
        {
            "label": "1",
            "correct_answer": "架空の模範解答",
            "alt_answers": ["架空の別解"],
            "sub_question_number": None,
            "answer_count": 2,
            "key_points": ["架空の要点A", "架空の要点B"],
        }
    ]
    candidate["explanations"] = {"1": "架空の解説"}
    result = export(client, [candidate])
    assert result.status_code == 200, result.text
    again = reimport(client, result.json())
    assert again.status_code == 200, again.text
    blank = again.json()["candidates"][0]["question"]["blanks"][0]
    assert blank["answer_count"] == 2
    assert blank["key_points"] == ["架空の要点A", "架空の要点B"]


def test_export_refuses_ambiguous_or_unrepresentable_data(workspace):
    client, _, _ = workspace
    original = preview(client).json()["candidates"][0]
    for change, message in [
        (lambda item: item["question"].update(exam_section=None), "試験区分"),
        (lambda item: item["csv_source"].update(questions=[{}]), "元CSV"),
        (
            lambda item: item["question"]["blanks"][0].update(alt_answers=["一項目｜区切り"]),
            "区切り文字",
        ),
    ]:
        candidate = deepcopy(original)
        change(candidate)
        result = export(client, [candidate])
        assert result.status_code == 400, result.text
        assert message in result.json()["detail"]
    duplicate = export(client, [original, original])
    assert duplicate.status_code == 400 and "重複" in duplicate.json()["detail"]
    # 小問ごとの模範解答の行数を黙って減らさない。
    q = original["question"]
    q.update(question_type="short_answer", text="架空の記述", sub_questions=[])
    q["blanks"] = [
        {"label": str(n), "correct_answer": "模範解答", "sub_question_number": None} for n in [1, 2]
    ]
    result = export(client, [original])
    assert result.status_code == 400 and "複数" in result.json()["detail"]


def test_export_requires_admin_and_trusted_origin(workspace):
    client, _, _ = workspace
    candidates = preview(client).json()["candidates"]
    assert (
        client.post("/api/admin/import-workspace/csv-export", json={"candidates": []}).status_code
        == 403
    )
    login_as(client, "learner")
    assert export(client, candidates).status_code == 403


def test_export_rejects_invalid_request_and_unsafe_images(workspace):
    client, _, _ = workspace
    assert export(client, []).status_code == 400
    original = preview(client).json()["candidates"][0]
    original["question"]["images"] = [{"image_path": "images/../../secret.png"}]
    result = export(client, [original])
    assert result.status_code == 400


def test_export_keeps_correction_underlined_and_refuses_different_choice_sets(workspace):
    client, _, _ = workspace
    candidates = preview(client).json()["candidates"]
    correction = next(
        item for item in candidates if item["question"]["question_type"] == "correction"
    )
    result = export(client, [correction])
    assert result.status_code == 200, result.text
    assert all(row["underlined"] for row in rows(result.json()["answer_csv"]))
    fill = next(item for item in candidates if item["question"]["question_type"] == "fill_in")
    assert len(fill["question"]["blanks"]) > 1
    for blank in fill["question"]["blanks"]:
        blank["choices"] = [blank["correct_answer"], "架空の共通の誤答"]
    result = export(client, [fill])
    assert result.status_code == 400 and "大問共通" in result.json()["detail"]


def test_export_converts_legacy_common_blank_to_csv_subquestion(workspace):
    client, _, _ = workspace
    candidate = preview(client).json()["candidates"][0]
    candidate["csv_source"] = None
    q = candidate["question"]
    q.update(question_type="fill_in", text="架空の語句は{{イ}}。", sub_questions=[])
    q["blanks"] = [{"label": "イ", "correct_answer": "架空の答え", "sub_question_number": None}]
    candidate["explanations"] = {"イ": "架空の解説"}
    result = export(client, [candidate])
    assert result.status_code == 200, result.text
    again = reimport(client, result.json())
    assert again.status_code == 200, again.text
    q = again.json()["candidates"][0]["question"]
    assert q["sub_questions"] == [{"number": 1, "text": "架空の語句は{{イ}}。"}]
    assert q["blanks"][0]["sub_question_number"] == 1


def test_export_bounds_request_size(workspace):
    client, _, _ = workspace
    result = client.post(
        "/api/admin/import-workspace/csv-export",
        content=b" " * (20 * 1024 * 1024 + 1),
        headers={**ORIGIN, "Content-Type": "application/json"},
    )
    assert result.status_code == 413
