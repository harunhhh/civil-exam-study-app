import json
from datetime import UTC, datetime
from pathlib import Path

import pymupdf
import pytest
from conftest import login_as
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import database_url
from app.models import (
    AnswerLog,
    Blank,
    BlankImage,
    Explanation,
    Field,
    KeyPoint,
    Question,
    QuestionImage,
    Subfield,
)
from app.services import import_workspace
from scripts.check_llm_csv import FIELD_LIST, SUBFIELDS

ORIGIN = {"Origin": "http://testserver"}
SAMPLES = Path(__file__).resolve().parents[2] / "docs" / "import" / "samples"


@pytest.fixture
def workspace(database_api, monkeypatch, tmp_path):
    client, engine = database_api
    monkeypatch.setattr(database_url, "DATA_DIR", tmp_path)
    with Session(engine) as db:
        for order, name in enumerate(FIELD_LIST):
            field = Field(name=name, display_order=order)
            db.add(field)
            db.flush()
            for i, sub in enumerate(sorted(SUBFIELDS.get(name, ()))):
                db.add(Subfield(field_id=field.field_id, name=sub, theme="架空", display_order=i))
        db.commit()
    login_as(client)
    return client, engine, tmp_path


def preview(client, grade=1):
    return client.post(
        "/api/admin/import-workspace/csv-preview",
        files={
            "question_file": (
                "問題.csv",
                (SAMPLES / f"R5_{grade}級_問題.csv").read_bytes(),
                "text/csv",
            ),
            "answer_file": (
                "答え.csv",
                (SAMPLES / f"R5_{grade}級_答え.csv").read_bytes(),
                "text/csv",
            ),
        },
        headers=ORIGIN,
    )


def payload(candidate):
    return {key: candidate[key] for key in ["question", "expected_id", "explanations"]}


def png():
    pixmap = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.Rect(0, 0, 10, 10), False)
    pixmap.clear_with(255)
    return pixmap.tobytes("png")


def test_pair_preview_and_atomic_register_with_both_image_targets(workspace):
    client, engine, folder = workspace
    response = preview(client)
    assert response.status_code == 200, response.text
    candidates = response.json()["candidates"]
    assert candidates
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Question)) == 0
    candidate = candidates[0]
    draft = payload(candidate)
    label = draft["question"]["blanks"][0]["label"]
    draft["explanations"][label] = "架空の解説"
    draft["attachments"] = [
        {"file_index": 0, "target_label": None},
        {"file_index": 0, "target_label": label},
    ]
    saved = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files={"files": ("diagram.png", png(), "image/png")},
        headers=ORIGIN,
    )
    assert saved.status_code == 201, saved.text
    assert len(saved.json()["images"]) == 1
    first = saved.json()["blanks"][0]
    assert len(first["images"]) == 1 and first["explanation"] == "架空の解説"
    assert len(list((folder / "images").glob("*.png"))) == 1
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Question)) == 1
        assert db.scalar(select(func.count()).select_from(QuestionImage)) == 1
        assert db.scalar(select(func.count()).select_from(BlankImage)) == 1
        assert db.scalar(select(func.count()).select_from(Explanation)) == sum(
            bool(body.strip()) for body in draft["explanations"].values()
        )
    # 同じ新規登録の再送信は上書きせず拒否する。
    duplicate = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files={"files": ("diagram.png", png(), "image/png")},
        headers=ORIGIN,
    )
    assert duplicate.status_code == 409
    assert len(list((folder / "images").glob("*.png"))) == 1


def test_pair_keys_permissions_and_missing_answers(workspace):
    client, engine, _ = workspace
    mismatched = client.post(
        "/api/admin/import-workspace/csv-preview",
        files={
            "question_file": ("問題.csv", (SAMPLES / "R5_1級_問題.csv").read_bytes()),
            "answer_file": ("答え.csv", (SAMPLES / "R5_2級_答え.csv").read_bytes()),
        },
        headers=ORIGIN,
    )
    assert mismatched.status_code == 400
    result = preview(client, 2).json()
    assert result["total"] == len(result["candidates"])
    assert any(
        "experience" in row["question"].get("editor_state", {}).get("formats", {}).values()
        for row in result["candidates"]
    )
    login_as(client, "learner")
    assert preview(client).status_code == 403
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Question)) == 0


def test_register_rollback_discards_new_images(workspace, monkeypatch):
    client, engine, folder = workspace
    draft = payload(preview(client).json()["candidates"][0])
    draft["attachments"] = [{"file_index": 0, "target_label": None}]

    def fail(_):
        raise HTTPException(503, "架空の保存失敗")

    monkeypatch.setattr(import_workspace, "commit", fail)
    result = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files={"files": ("diagram.png", png(), "image/png")},
        headers=ORIGIN,
    )
    assert result.status_code == 503
    with Session(engine) as db:
        for model in [Question, Blank, QuestionImage, BlankImage, KeyPoint]:
            assert db.scalar(select(func.count()).select_from(model)) == 0
    assert not list((folder / "images").glob("*.png"))


def test_pdf_gallery_uses_pdfpng_and_does_not_save_or_assign(workspace):
    client, engine, folder = workspace
    with pymupdf.open() as doc:
        page = doc.new_page()
        page.draw_rect(pymupdf.Rect(100, 100, 300, 220), color=(0, 0, 0))
        pdf = doc.tobytes()
    result = client.post(
        "/api/admin/import-workspace/pdf-images",
        files={"files": ("架空の問題.pdf", pdf, "application/pdf")},
        headers=ORIGIN,
    )
    assert result.status_code == 200, result.text
    assert result.json()["images"]
    assert result.json()["images"][0]["data_url"].startswith("data:image/png;base64,")
    assert "question_id" not in result.json()["images"][0]
    assert not list(folder.rglob("*.png"))
    bad = client.post(
        "/api/admin/import-workspace/pdf-images",
        files={"files": ("bad.pdf", b"not a PDF", "application/pdf")},
        headers=ORIGIN,
    )
    assert bad.status_code == 400
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Question)) == 0


def test_update_requires_fresh_version_and_preserves_images(workspace):
    client, _, folder = workspace
    candidate = preview(client).json()["candidates"][0]
    draft = payload(candidate)
    draft["attachments"] = [{"file_index": 0, "target_label": None}]
    response = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files={"files": ("diagram.png", png(), "image/png")},
        headers=ORIGIN,
    )
    assert response.status_code == 201
    question_id = response.json()["question_id"]
    refreshed = next(
        row for row in preview(client).json()["candidates"] if row["expected_id"] == question_id
    )
    update = payload(refreshed)
    update["question"]["text"] += " 架空の追記"
    saved = client.post(
        "/api/admin/import-workspace/register", data={"payload": json.dumps(update)}, headers=ORIGIN
    )
    assert saved.status_code == 201, saved.text
    assert len(saved.json()["images"]) == 1 and saved.json()["text"].endswith("架空の追記")
    stale = client.post(
        "/api/admin/import-workspace/register", data={"payload": json.dumps(update)}, headers=ORIGIN
    )
    assert stale.status_code == 409
    assert len(list((folder / "images").glob("*.png"))) == 1


def test_bad_second_image_cleans_first_uploaded_file(workspace):
    client, engine, folder = workspace
    draft = payload(preview(client).json()["candidates"][0])
    draft["attachments"] = [
        {"file_index": 0, "target_label": None},
        {"file_index": 1, "target_label": None},
    ]
    response = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files=[
            ("files", ("good.png", png(), "image/png")),
            ("files", ("bad.png", b"not an image", "image/png")),
        ],
        headers=ORIGIN,
    )
    assert response.status_code == 400
    assert not list((folder / "images").glob("*.png"))
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Question)) == 0


def test_manual_choice_question_with_two_images_per_target_and_learner_flow(workspace):
    client, engine, _ = workspace
    with Session(engine) as db:
        field_id = db.scalar(select(Field.field_id).limit(1))
    draft = {
        "question": {
            "grade": 2,
            "year": 2026,
            "number": 1,
            "field_id": field_id,
            "question_type": "fill_in",
            "text": "架空の選択問題です。",
            "sub_questions": [{"number": 1, "text": "適切なものは{{1}}です。"}],
            "blanks": [
                {
                    "label": "1",
                    "correct_answer": "架空の正答",
                    "alt_answers": [],
                    "choices": ["架空の正答", "架空の誤答"],
                    "sub_question_number": 1,
                }
            ],
        },
        "expected_id": None,
        "explanations": {"1": "架空の解説"},
        "attachments": [
            {"file_index": 1, "target_label": None},
            {"file_index": 0, "target_label": None},
            {"file_index": 0, "target_label": "1"},
            {"file_index": 1, "target_label": "1"},
        ],
    }
    result = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files=[("files", ("a.png", png(), "image/png")), ("files", ("b.png", png(), "image/png"))],
        headers=ORIGIN,
    )
    assert result.status_code == 201, result.text
    saved = result.json()
    assert len(saved["images"]) == len(saved["blanks"][0]["images"]) == 2
    assert [item["image_path"] for item in saved["images"]] == [
        item["image_path"] for item in reversed(saved["blanks"][0]["images"])
    ]
    login_as(client, "learner")
    session = client.post("/api/quiz-sessions", json={"grade": 2, "count": 1}, headers=ORIGIN)
    assert session.status_code == 200, session.text
    question = session.json()["questions"][0]
    assert len(question["images"]) == 2
    assert "correct_answer" not in question["blanks"][0]
    answer = client.post(
        "/api/answers",
        json={
            "question_id": saved["question_id"],
            "submitted_only": True,
            "answers": [{"blank_id": saved["blanks"][0]["blank_id"], "answer": "架空の正答"}],
        },
        headers=ORIGIN,
    )
    assert answer.status_code == 200, answer.text
    body = answer.json()
    assert body["results"][0]["is_correct"]
    assert len(body["results"][0]["images"]) == 2
    assert body["results"][0]["explanation"] == "架空の解説"


def test_pdf_pool_contains_images_from_problem_and_answer_sources(workspace):
    client, _, _ = workspace
    document = pymupdf.open()
    page = document.new_page()
    page.draw_rect(pymupdf.Rect(50, 50, 300, 300))
    pdf = document.tobytes()
    document.close()
    result = client.post(
        "/api/admin/import-workspace/pdf-images",
        files=[
            ("files", ("problem.pdf", pdf, "application/pdf")),
            ("files", ("answer.pdf", pdf, "application/pdf")),
        ],
        headers=ORIGIN,
    )
    assert result.status_code == 200, result.text
    assert {image["source"] for image in result.json()["images"]} == {"problem.pdf", "answer.pdf"}
    assert all("question_id" not in image for image in result.json()["images"])


def test_repeated_edits_keep_version_and_do_not_duplicate_saved_images(workspace):
    client, _, folder = workspace
    candidate = preview(client).json()["candidates"][0]
    draft = payload(candidate)
    label = draft["question"]["blanks"][0]["label"]
    draft["replace_images"] = True
    draft["question"]["images"] = []
    for blank in draft["question"]["blanks"]:
        blank["images"] = []
    draft["attachments"] = [
        {"file_index": 0, "target_label": None},
        {"file_index": 0, "target_label": label},
    ]
    first = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files={"files": ("diagram.png", png(), "image/png")},
        headers=ORIGIN,
    )
    assert first.status_code == 201, first.text
    saved = first.json()
    assert len(saved["import_attachments"]) == 2
    path = saved["import_attachments"][0]["image_path"]
    draft["expected_id"] = saved["question_id"]
    draft["question"]["version"] = saved["version"]
    draft["question"]["text"] += "（編集）"
    draft["question"]["images"] = [{"image_path": path}]
    for blank in draft["question"]["blanks"]:
        if blank["label"] == label:
            blank["images"] = [{"image_path": path}]
    draft["attachments"] = []
    second = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        headers=ORIGIN,
    )
    assert second.status_code == 201, second.text
    updated = second.json()
    assert updated["question_id"] == saved["question_id"]
    assert updated["version"] == saved["version"] + 1
    assert updated["import_attachments"] == []
    assert len(updated["images"]) == 1
    assert len(next(b for b in updated["blanks"] if b["label"] == label)["images"]) == 1
    assert len(list((folder / "images").glob("*.png"))) == 1
    conflict = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        headers=ORIGIN,
    )
    assert conflict.status_code == 409
    draft["question"]["version"] = updated["version"]
    draft["question"]["images"] = []
    third = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        headers=ORIGIN,
    )
    assert third.status_code == 201, third.text
    assert third.json()["images"] == []
    # 解説側が同じファイルを参照しているので、問題側から外しても消えない。
    assert (folder / path).exists()
    reloaded = preview(client).json()["candidates"][0]
    assert reloaded["base_images"]["answers"][label][0]["image_path"] == path


def test_explicit_image_update_requires_complete_image_lists(workspace):
    client, _, _ = workspace
    draft = payload(preview(client).json()["candidates"][0])
    draft["replace_images"] = True
    result = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        headers=ORIGIN,
    )
    assert result.status_code == 400
    assert "画像一覧" in result.json()["detail"]


def test_saved_import_can_be_deleted_and_restored_without_losing_history_or_images(workspace):
    client, engine, folder = workspace
    draft = payload(preview(client).json()["candidates"][0])
    draft["attachments"] = [{"file_index": 0, "target_label": None}]
    created = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files={"files": ("diagram.png", png(), "image/png")},
        headers=ORIGIN,
    )
    assert created.status_code == 201, created.text
    saved = created.json()
    qid = saved["question_id"]
    bid = saved["blanks"][0]["blank_id"]
    image = saved["images"][0]["image_path"]
    with Session(engine) as db:
        db.add(
            AnswerLog(
                user_id=2,
                blank_id=bid,
                answer="架空",
                is_correct=False,
                answered_at=datetime.now(UTC),
            )
        )
        db.commit()
    response = client.delete(f"/api/admin/questions/{qid}", headers=ORIGIN)
    assert response.status_code == 204
    assert client.get("/api/admin/questions").json()["total"] == 0
    assert client.get("/api/admin/questions?deleted=true").json()["total"] == 1
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 1
        assert db.get(Question, qid).deleted_at is not None
    assert (folder / image).exists()
    restored = client.post(f"/api/admin/questions/{qid}/restore", headers=ORIGIN)
    assert restored.status_code == 200, restored.text
    assert restored.json()["question_id"] == qid
    assert restored.json()["version"] == saved["version"]
    assert restored.json()["blanks"][0]["blank_id"] == bid
    assert restored.json()["images"][0]["image_path"] == image
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(AnswerLog)) == 1
        assert db.get(Question, qid).deleted_at is None


def test_restore_and_resave_keeps_existing_explanation_when_csv_is_empty(workspace):
    client, engine, _ = workspace
    original = preview(client).json()["candidates"][0]
    draft = payload(original)
    label = draft["question"]["blanks"][0]["label"]
    draft["explanations"][label] = "画面で追加した架空の解説"
    created = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        headers=ORIGIN,
    )
    assert created.status_code == 201, created.text
    saved = created.json()
    qid = saved["question_id"]
    with Session(engine) as db:
        before = db.scalar(select(func.count()).select_from(Explanation))
    assert client.delete(f"/api/admin/questions/{qid}", headers=ORIGIN).status_code == 204
    # 元CSVの空の解説で、登録済みの解説を覆い隠さない。
    candidate = preview(client).json()["candidates"][0]
    assert candidate["deleted"]
    assert candidate["explanations"][label] == "画面で追加した架空の解説"
    restored = client.post(f"/api/admin/questions/{qid}/restore", headers=ORIGIN)
    assert restored.status_code == 200
    # 古い画面などから空欄が届いても削除とは扱わず、未変更の再保存を許可する。
    retry = payload(candidate)
    retry["explanations"][label] = "  "
    updated = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(retry)},
        headers=ORIGIN,
    )
    assert updated.status_code == 201, updated.text
    blank = next(blank for blank in updated.json()["blanks"] if blank["label"] == label)
    assert blank["explanation"] == "画面で追加した架空の解説"
    assert blank["blank_id"] == saved["blanks"][0]["blank_id"]
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Explanation)) == before
    # 非空欄の変更は通常どおり履歴を追加できる。
    retry["question"]["version"] = updated.json()["version"]
    retry["explanations"][label] = "修正した架空の解説"
    changed = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(retry)},
        headers=ORIGIN,
    )
    assert changed.status_code == 201, changed.text
    assert (
        next(blank for blank in changed.json()["blanks"] if blank["label"] == label)["explanation"]
        == "修正した架空の解説"
    )
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(Explanation)) == before + 1


def test_new_images_can_be_inserted_before_and_between_existing_images(workspace):
    client, _, _ = workspace
    draft = payload(preview(client).json()["candidates"][0])
    draft["replace_images"] = True
    draft["question"]["images"] = []
    for blank in draft["question"]["blanks"]:
        blank["images"] = []
    draft["attachments"] = [
        {"file_index": 0, "target_label": None},
        {"file_index": 1, "target_label": None},
    ]
    first = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files=[
            ("files", ("old-a.png", png(), "image/png")),
            ("files", ("old-b.png", png(), "image/png")),
        ],
        headers=ORIGIN,
    )
    assert first.status_code == 201, first.text
    saved = first.json()
    old_paths = [row["image_path"] for row in saved["import_attachments"]]
    draft["expected_id"] = saved["question_id"]
    draft["question"]["version"] = saved["version"]
    draft["question"]["images"] = [{"image_path": path} for path in old_paths]
    # Request order intentionally differs from display order; response still maps to request files.
    draft["attachments"] = [
        {"file_index": 0, "target_label": None, "position": 2},
        {"file_index": 1, "target_label": None, "position": 0},
    ]
    second = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files=[
            ("files", ("new-middle.png", png(), "image/png")),
            ("files", ("new-first.png", png(), "image/png")),
        ],
        headers=ORIGIN,
    )
    assert second.status_code == 201, second.text
    result = second.json()
    added = [row["image_path"] for row in result["import_attachments"]]
    assert [row["image_path"] for row in result["images"]] == [
        added[1],
        old_paths[0],
        added[0],
        old_paths[1],
    ]


def test_csv_preview_does_not_leak_temp_dir_paths_in_errors(workspace):
    client, _, _ = workspace
    bad = client.post(
        "/api/admin/import-workspace/csv-preview",
        files={
            "question_file": ("問題.csv", b"grade,year\n1,2023\n", "text/csv"),
            "answer_file": ("答え.csv", b"grade,year\n1,2023\n", "text/csv"),
        },
        headers=ORIGIN,
    )
    assert bad.status_code == 400
    detail = bad.json()["detail"]
    assert "shikaku-csv-" not in detail
    assert "問題.csv" in detail
    assert import_workspace._strip_folder_prefix(
        r"C:\Users\test\AppData\Local\Temp\shikaku-csv-123\問題.csv: 1行目の列名が見本と違います。",
        r"C:\Users\test\AppData\Local\Temp\shikaku-csv-123",
    ).startswith("問題.csv:")
