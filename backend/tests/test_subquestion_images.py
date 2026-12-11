import csv
import io
import json
from random import Random

import pytest
from pydantic import ValidationError
from sqlalchemy.orm import Session
from test_import_workspace import ORIGIN, payload, png, preview, workspace  # noqa: F401

from app.db.quiz import DatabaseQuestionRepository
from app.schemas.import_workspace import RegisterCandidate
from app.schemas.questions import QuestionInput
from app.services.quiz import _to_public_question


def test_images_survive_edit_csv_delete_restore_history(workspace):  # noqa: F811
    client, engine, folder = workspace
    candidate = next(
        row
        for row in preview(client).json()["candidates"]
        if len(row["question"]["sub_questions"]) >= 2
    )
    draft = payload(candidate)
    numbers = [sub["number"] for sub in draft["question"]["sub_questions"]][:2]
    draft["attachments"] = [
        {"file_index": 0, "target_label": None, "sub_question_number": numbers[0]},
        {"file_index": 0, "target_label": None, "sub_question_number": numbers[1]},
        {"file_index": 1, "target_label": None},
    ]
    response = client.post(
        "/api/admin/import-workspace/register",
        data={"payload": json.dumps(draft)},
        files=[("files", ("a.png", png(), "image/png")), ("files", ("b.png", png(), "image/png"))],
        headers=ORIGIN,
    )
    assert response.status_code == 201, response.text
    saved = response.json()
    qid = saved["question_id"]
    assert [image["sub_question_number"] for image in saved["images"]] == [*numbers, None]
    assert saved["images"][0]["image_path"] == saved["images"][1]["image_path"]
    with Session(engine) as db:
        record = DatabaseQuestionRepository(db).find_candidates(saved["grade"], [], [], [qid])[0]
        public = _to_public_question(record, Random(0))
        assert [image.sub_question_number for image in public.images] == [*numbers, None]
    again = next(row for row in preview(client).json()["candidates"] if row["expected_id"] == qid)
    assert [image["sub_question_number"] for image in again["base_images"]["problem"]] == [
        *numbers,
        None,
    ]
    question = {key: value for key, value in saved.items() if key in QuestionInput.model_fields}
    question["images"] = [
        {key: image[key] for key in ("image_path", "label", "sub_question_number")}
        for image in saved["images"]
    ]
    for blank in question["blanks"]:
        blank.pop("explanation", None)
        blank["images"] = [
            {key: image[key] for key in ("image_path", "label")} for image in blank["images"]
        ]
    exported = client.post(
        "/api/admin/import-workspace/csv-export",
        json={"candidates": [{"question": question}]},
        headers=ORIGIN,
    )
    assert exported.status_code == 200, exported.text
    rows = list(csv.DictReader(io.StringIO(exported.json()["question_csv"].lstrip("\ufeff"))))
    image_rows = {int(row["sub_number"]): row["image_file"] for row in rows}
    assert image_rows[numbers[0]] == image_rows[numbers[1]] != ""
    assert image_rows[0] != image_rows[numbers[0]]
    question["preserve_removed"] = True
    question["text"] += "（編集確認）"
    updated = client.put(f"/api/admin/questions/{qid}", json=question, headers=ORIGIN)
    assert updated.status_code == 200, updated.text
    assert client.delete(f"/api/admin/questions/{qid}", headers=ORIGIN).status_code == 204
    restored = client.post(f"/api/admin/questions/{qid}/restore", headers=ORIGIN)
    assert restored.status_code == 200, restored.text
    assert [image["sub_question_number"] for image in restored.json()["images"]] == [*numbers, None]
    history = client.get(f"/api/admin/import-workspace/history/{qid}").json()
    assert history
    for revision in history:
        assert [image["sub_question_number"] for image in revision["snapshot"]["images"]] == [
            *numbers,
            None,
        ]

    # Re-import the exported files with the CLI: each question row owns its image.
    from scripts.import_llm_csv import run

    question_file = folder / exported.json()["question_filename"]
    answer_file = folder / exported.json()["answer_filename"]
    question_file.write_text(exported.json()["question_csv"], encoding="utf-8")
    answer_file.write_text(exported.json()["answer_csv"], encoding="utf-8")
    with Session(engine) as db:
        run(db, [str(question_file), str(answer_file)])
    after_csv = client.get(f"/api/admin/questions/{qid}").json()
    assert sorted(image["sub_question_number"] or 0 for image in after_csv["images"]) == [
        0,
        *numbers,
    ]


def test_reject_image_on_missing_subquestion_or_explanation_scope(workspace):  # noqa: F811
    client, _, _ = workspace
    draft = payload(preview(client).json()["candidates"][0])
    draft["question"]["images"] = [{"image_path": "images/fake.png", "sub_question_number": 50}]
    with pytest.raises(ValidationError, match="画像の小問番号"):
        RegisterCandidate(**draft)
    draft["question"]["images"] = []
    draft["attachments"] = [
        {
            "file_index": 0,
            "target_label": draft["question"]["blanks"][0]["label"],
            "sub_question_number": 1,
        }
    ]
    with pytest.raises(ValidationError, match="画像の小問番号"):
        RegisterCandidate(**draft)
