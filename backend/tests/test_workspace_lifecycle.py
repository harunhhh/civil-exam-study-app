import json
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_import_workspace import ORIGIN

from app.models import AnswerLog, Blank, Explanation, SubQuestion

pytest_plugins = ["test_import_workspace"]


def save(client, draft):
    return client.post(
        "/api/admin/import-workspace/register", data={"payload": json.dumps(draft)}, headers=ORIGIN
    )


def workspace_draft():
    return {
        "expected_id": None,
        "question": {
            "grade": 1,
            "year": 2025,
            "number": 90,
            "field_id": None,
            "question_type": "short_answer",
            "text": "架空の前文",
            "exam_section": "original",
            "preserve_removed": True,
            "editor_state": {"formats": {"1": "fill_in", "2": "short_answer", "3": "experience"}},
            "sub_questions": [
                {"number": 1, "text": "答えは{{イ}}"},
                {"number": 2, "text": "架空の目的を述べなさい"},
                {"number": 3, "text": "架空の経験を述べなさい"},
            ],
            "blanks": [
                {"label": "イ", "correct_answer": "架空の語句", "sub_question_number": 1},
                {"label": "記述", "correct_answer": "架空の模範解答", "sub_question_number": 2},
                {"label": "経験", "correct_answer": "", "sub_question_number": 3},
            ],
        },
        "explanations": {"イ": "架空の説明", "記述": "架空の解説"},
    }


def resave_draft(result):
    allowed = [
        "grade",
        "year",
        "number",
        "field_id",
        "question_type",
        "text",
        "exam_section",
        "editor_state",
        "sub_questions",
        "version",
    ]
    question = {key: result[key] for key in allowed}
    question["preserve_removed"] = True
    question["blanks"] = [
        {
            key: blank[key]
            for key in [
                "blank_id",
                "label",
                "correct_answer",
                "alt_answers",
                "choices",
                "sub_question_number",
            ]
        }
        for blank in result["blanks"]
    ]
    return {
        "question": question,
        "expected_id": result["question_id"],
        "explanations": {blank["label"]: blank["explanation"] or "" for blank in result["blanks"]},
    }


def test_save_delete_restore_resave_repeatedly_preserves_ids_and_explanations(workspace):
    client, engine, _ = workspace
    created = save(client, workspace_draft())
    assert created.status_code == 201, created.text
    result = created.json()
    initial_ids = [blank["blank_id"] for blank in result["blanks"]]
    for _ in range(3):
        assert (
            client.delete(
                f"/api/admin/questions/{result['question_id']}", headers=ORIGIN
            ).status_code
            == 204
        )
        restored = client.post(
            f"/api/admin/questions/{result['question_id']}/restore", headers=ORIGIN
        )
        assert restored.status_code == 200, restored.text
        updated = save(client, resave_draft(result))
        assert updated.status_code == 201, updated.text
        result = updated.json()
        assert [blank["blank_id"] for blank in result["blanks"]] == initial_ids
        assert result["blanks"][0]["explanation"] == "架空の説明"
    history = client.get(f"/api/admin/import-workspace/history/{result['question_id']}")
    assert history.status_code == 200
    assert len(history.json()) == 9
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Explanation)) == 2


def test_remove_saved_middle_subquestion_renumber_and_restore_from_revision(workspace):
    client, engine, _ = workspace
    result = save(client, workspace_draft()).json()
    removed_id = result["blanks"][1]["blank_id"]
    kept_sub_id = result["sub_questions"][2]["sub_question_id"]
    with Session(engine) as db:
        db.add(
            AnswerLog(
                user_id=2,
                blank_id=removed_id,
                answer="架空の過去回答",
                is_correct=True,
                answered_at=datetime.now(UTC),
            )
        )
        db.commit()
    draft = resave_draft(result)
    draft["question"]["sub_questions"] = [
        draft["question"]["sub_questions"][0],
        {**draft["question"]["sub_questions"][2], "number": 2},
    ]
    draft["question"]["blanks"] = [
        draft["question"]["blanks"][0],
        {**draft["question"]["blanks"][2], "sub_question_number": 2},
    ]
    draft["question"]["editor_state"] = {"formats": {"1": "fill_in", "2": "experience"}}
    draft["explanations"].pop("記述")
    response = save(client, draft)
    assert response.status_code == 201, response.text
    updated = response.json()
    assert [sub["number"] for sub in updated["sub_questions"]] == [1, 2]
    assert updated["sub_questions"][1]["sub_question_id"] == kept_sub_id
    assert [blank["label"] for blank in updated["blanks"]] == ["イ", "経験"]
    with Session(engine) as db:
        assert db.get(Blank, removed_id).archived
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 1
        assert db.scalar(select(func.count()).select_from(Explanation)) == 2
    # 履歴に小問・解答が残り、同じIDを復元できる。
    revision = client.get(f"/api/admin/import-workspace/history/{result['question_id']}").json()[0]
    restored = resave_draft(revision["snapshot"])
    restored["question"]["version"] = updated["version"]
    again = save(client, restored)
    assert again.status_code == 201, again.text
    assert again.json()["blanks"][1]["blank_id"] == removed_id
    with Session(engine) as db:
        assert not db.get(Blank, removed_id).archived
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 1


def test_edit_screen_save_after_import_keeps_archived_subquestion(workspace):
    """取り込みで小問を作り直したあとも、編集画面からいつもどおり保存できる。

    解答履歴のある空欄は、前の版の小問ごとアーカイブとして残る。編集画面の保存
    （preserve_removed なし）が、その小問を「一覧にない小問」として消そうとして
    400 にならないことと、前の版が残っていることを確かめる。
    """
    client, engine, _ = workspace
    result = save(client, workspace_draft()).json()
    qid = result["question_id"]
    old_blank_id = result["blanks"][1]["blank_id"]
    old_sub_id = result["sub_questions"][1]["sub_question_id"]
    with Session(engine) as db:
        db.add(
            AnswerLog(
                user_id=2,
                blank_id=old_blank_id,
                answer="架空の過去回答",
                is_correct=True,
                answered_at=datetime.now(UTC),
            )
        )
        db.commit()
    # 取り込みで小問2 の空欄を作り直す（記述 → 記述2）。前の版は履歴のために残る
    draft = resave_draft(result)
    draft["question"]["sub_questions"] = [
        {key: sub[key] for key in ("number", "text")} for sub in result["sub_questions"]
    ]
    draft["question"]["blanks"][1] = {
        "label": "記述2",
        "correct_answer": "架空の新しい模範解答",
        "sub_question_number": 2,
    }
    draft["explanations"].pop("記述")
    imported = save(client, draft)
    assert imported.status_code == 201, imported.text
    with Session(engine) as db:
        assert db.get(Blank, old_blank_id).archived
        assert db.get(SubQuestion, old_sub_id).archived
    # 編集画面からの保存（前文を直すだけ）
    edited = resave_draft(imported.json())["question"]
    edited.pop("preserve_removed")
    edited["text"] = "架空の前文（編集）"
    response = client.put(f"/api/admin/questions/{qid}", json=edited, headers=ORIGIN)
    assert response.status_code == 200, response.text
    assert [sub["number"] for sub in response.json()["sub_questions"]] == [1, 2, 3]
    with Session(engine) as db:
        assert db.get(SubQuestion, old_sub_id).archived
        assert db.get(Blank, old_blank_id).sub_question_id == old_sub_id
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 1


def test_mixed_formats_and_original_section_csv_round_trip(workspace):
    client, _, _ = workspace
    draft = workspace_draft()
    response = client.post(
        "/api/admin/import-workspace/csv-export",
        json={
            "candidates": [{"question": draft["question"], "explanations": draft["explanations"]}]
        },
        headers=ORIGIN,
    )
    assert response.status_code == 200, response.text
    exported = response.json()
    assert "question_format" in exported["question_csv"]
    result = client.post(
        "/api/admin/import-workspace/csv-preview",
        files={
            "question_file": ("問題.csv", exported["question_csv"].encode("utf-8")),
            "answer_file": ("答え.csv", exported["answer_csv"].encode("utf-8")),
        },
        headers=ORIGIN,
    )
    assert result.status_code == 200, result.text
    row = result.json()["candidates"][0]
    assert row["question"]["editor_state"]["formats"]["1"] == "fill_in"
    assert row["question"]["editor_state"]["formats"]["2"] == "short_answer"
    assert row["question"]["editor_state"]["formats"]["3"] == "experience"
    assert row["question"]["exam_section"] == "original"
    assert row["question"]["blanks"][2]["correct_answer"] == ""
    assert [blank["label"] for blank in row["question"]["blanks"]] == ["イ", "記述", "経験"]


def test_parent_format_is_derived_from_answered_subquestions(workspace):
    client, _, _ = workspace
    draft = workspace_draft()
    draft["question"]["sub_questions"] = draft["question"]["sub_questions"][:1]
    draft["question"]["blanks"] = draft["question"]["blanks"][:1]
    draft["question"]["editor_state"]["formats"] = {"0": "short_answer", "1": "fill_in"}
    draft["explanations"] = {"イ": "架空の解説"}
    result = save(client, draft)
    assert result.status_code == 201, result.text
    assert result.json()["question_type"] == "fill_in"


def test_formats_can_differ_within_one_subquestion_and_survive_csv_and_restore(workspace):
    client, _, _ = workspace
    draft = workspace_draft()
    q = draft["question"]
    q["sub_questions"] = [{"number": 1, "text": "語句{{イ}}と施工経験を答えなさい"}]
    q["blanks"] = [
        {"label": "イ", "correct_answer": "養生", "sub_question_number": 1},
        {"label": "ロ", "correct_answer": "", "sub_question_number": 1},
    ]
    q["editor_state"] = {
        "formats": {"1": "fill_in"},
        "blank_formats": {"イ": "fill_in", "ロ": "experience"},
    }
    draft["explanations"] = {"イ": "説明"}
    response = save(client, draft)
    assert response.status_code == 201, response.text
    record = response.json()
    assert record["created_at"]
    created_at = record["created_at"]
    assert record["editor_state"]["blank_formats"] == {"イ": "fill_in", "ロ": "experience"}
    saved = save(client, resave_draft(record))
    assert saved.status_code == 201, saved.text
    assert saved.json()["created_at"] == created_at
    export_draft = resave_draft(saved.json())
    export_draft.pop("expected_id")
    exported = client.post(
        "/api/admin/import-workspace/csv-export",
        json={"candidates": [export_draft]},
        headers=ORIGIN,
    )
    assert exported.status_code == 200, exported.text
    content = exported.json()
    preview = client.post(
        "/api/admin/import-workspace/csv-preview",
        files={
            "question_file": ("問題.csv", content["question_csv"].encode("utf-8"), "text/csv"),
            "answer_file": ("答え.csv", content["answer_csv"].encode("utf-8"), "text/csv"),
        },
        headers=ORIGIN,
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["candidates"][0]["question"]["editor_state"]["blank_formats"] == {
        "イ": "fill_in",
        "ロ": "experience",
    }
