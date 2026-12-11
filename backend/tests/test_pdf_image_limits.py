"""巨大画像を生成せず、すべてのPDF取り込み経路の資源制限を検証する。"""

import base64
from types import SimpleNamespace
from unittest.mock import Mock

import pymupdf
import pytest
from conftest import login_as
from fastapi import HTTPException

from app.services import pdf_image_gallery as gallery
from app.services.first_exam_pdf import (
    extract_first_exam_answers_from_pdf,
    extract_first_exam_questions_from_pdf,
)
from app.services.pdf_image_limits import PdfImageBudget


def pdf(kind="question", *, huge=False, split=False):
    with pymupdf.open() as document:
        page = document.new_page(width=10000 if huge else 300, height=10000 if huge else 400)
        if kind == "question":
            page.insert_text((72, 72), "【No. 1】", fontname="japan")
            if split:
                page.insert_text((72, 100), "Example question")
                for number in range(1, 5):
                    page.insert_text((72, 100 + number * 50), f"({number}) choice {number}")
        elif kind == "answer":
            page.insert_text((72, 72), "Answer sheet")
        page.draw_rect(pymupdf.Rect(80, 120, 9900 if huge else 240, 9900 if huge else 340))
        return document.tobytes()


def fake_png(monkeypatch, data=b"png"):
    render = Mock(return_value=SimpleNamespace(tobytes=lambda *_: data))
    monkeypatch.setattr(pymupdf.Page, "get_pixmap", render)
    return render


@pytest.mark.parametrize("mode", ["edit", "add"])
@pytest.mark.parametrize("kind", ["question", "answer"])
def test_huge_first_page_is_rejected_before_any_rasterization(monkeypatch, mode, kind):
    data = pdf(kind, huge=True)
    render = fake_png(monkeypatch)
    with pytest.raises(HTTPException) as error:
        gallery.extract_gallery([(f"R8_1Q_{kind}.pdf", data)], mode)
    assert error.value.status_code == 400
    render.assert_not_called()
    # 失敗後も抽出枠が解放され、次の正常なリクエストを受け付ける。
    assert gallery.extract_gallery([("R8_1Q_question.pdf", pdf())], "edit")["images"]


@pytest.mark.parametrize("width,allowed", [(4000, True), (4001, False)])
def test_pixel_limit_is_checked_before_rendering(monkeypatch, width, allowed):
    render = fake_png(monkeypatch)
    page = SimpleNamespace(rect=pymupdf.Rect(0, 0, width, 4000), get_pixmap=render)
    if allowed:
        assert PdfImageBudget().render(page, dpi=72) == b"png"
        render.assert_called_once()
    else:
        with pytest.raises(HTTPException):
            PdfImageBudget().render(page, dpi=72)
        render.assert_not_called()


def test_fractional_clip_uses_rounded_pixel_bounds():
    render = Mock()
    page = SimpleNamespace(rect=pymupdf.Rect(0, 0, 10, 10), get_pixmap=render)
    with pytest.raises(HTTPException):
        PdfImageBudget(max_pixels=1).render(page, dpi=72, clip=pymupdf.Rect(0.5, 0.5, 1.5, 1.5))
    render.assert_not_called()


@pytest.mark.parametrize("kind", ["question", "answer", "diagram"])
def test_single_image_and_request_output_limits_apply_to_every_route(monkeypatch, kind):
    data = pdf(kind)
    fake_png(monkeypatch, b"abcd")
    # 1枚の容量上限。ピクセル数に収まる画像も、エンコード後に検証する。
    budget = PdfImageBudget(max_image_bytes=3)
    with pymupdf.open(stream=data, filetype="pdf") as document, pytest.raises(HTTPException):
        budget.render(document[0], dpi=72)
    assert budget.image_count == 0
    assert budget.output_bytes == 0
    # 自動切り出しの画像も、リクエスト全体の容量に計上する。
    monkeypatch.setattr(gallery, "MAX_OUTPUT_BYTES", 3)
    with pytest.raises(HTTPException) as error:
        gallery.extract_gallery([(f"{kind}.pdf", data)])
    assert error.value.status_code == 400


def test_budget_is_shared_between_files_and_extraction_routes(monkeypatch):
    render = fake_png(monkeypatch, b"abc")
    monkeypatch.setattr(gallery, "MAX_OUTPUT_BYTES", 5)
    with pytest.raises(HTTPException):
        gallery.extract_gallery([("question.pdf", pdf()), ("diagram.pdf", pdf("diagram"))])
    assert render.call_count == 2


@pytest.mark.parametrize("mode", ["edit", "add"])
def test_image_count_stops_before_rendering_an_extra_file(monkeypatch, mode):
    render = fake_png(monkeypatch)
    monkeypatch.setattr(gallery, "MAX_GALLERY_IMAGES", 1)
    with pytest.raises(HTTPException):
        gallery.extract_gallery([("one.pdf", pdf()), ("two.pdf", pdf())], mode)
    assert render.call_count == 1


def test_question_choice_split_uses_the_same_budget_while_generating(monkeypatch):
    render = fake_png(monkeypatch)
    with pytest.raises(HTTPException):
        extract_first_exam_questions_from_pdf(
            pdf(split=True), "R8_1Q_A.pdf", budget=PdfImageBudget(max_images=2)
        )
    assert render.call_count == 2


def test_answer_table_rendering_uses_the_budget(monkeypatch):
    render = fake_png(monkeypatch)
    table = SimpleNamespace(bbox=(0, 0, 10000, 10000), extract=lambda: [["1"], ["2"]])
    monkeypatch.setattr(pymupdf.Page, "find_tables", lambda _: SimpleNamespace(tables=[table]))
    with pytest.raises(HTTPException):
        extract_first_exam_answers_from_pdf(pdf("answer", huge=True), "answer.pdf")
    render.assert_not_called()


@pytest.mark.parametrize(
    "mode,kind", [("edit", "question"), ("add", "question"), ("add", "answer"), ("add", "diagram")]
)
def test_normal_pdf_still_produces_real_png_without_db_or_file_writes(mode, kind):
    result = gallery.extract_gallery([(f"R8_1Q_{kind}.pdf", pdf(kind))], mode)
    assert result["images"]
    image = result["images"][0]
    assert image["page"] == 1
    assert image["source"] == f"R8_1Q_{kind}.pdf"
    if kind == "question" and mode == "edit":
        assert image["kind"] == "一次試験ページ"
        assert "question_number" not in image
    elif kind == "question":
        assert image["question_number"] == 1
        assert image["target_label"] is None
    png = base64.b64decode(image["data_url"].split(",", 1)[1])
    assert png.startswith(b"\x89PNG\r\n\x1a\n")


def test_normal_question_choice_order_and_metadata_are_unchanged():
    images = extract_first_exam_questions_from_pdf(pdf(split=True), "R8_1Q_A.pdf")
    assert [image["target_label"] for image in images] == [
        None,
        "choice:1",
        "choice:2",
        "choice:3",
        "choice:4",
    ]
    assert all(image["question_number"] == 1 for image in images)
    assert all(
        image["grade"] == 1 and image["year"] == 2026 and image["period"] == "A" for image in images
    )


@pytest.mark.parametrize("rotation", [0, 90, 180, 270])
def test_full_page_render_keeps_crop_rotation_and_pixels(rotation):
    with pymupdf.open(stream=pdf(), filetype="pdf") as document:
        page = document[0]
        page.set_cropbox(pymupdf.Rect(20, 30, 280, 370))
        page.set_rotation(rotation)
        expected = page.get_pixmap(dpi=180, alpha=False).tobytes("png")
        assert PdfImageBudget().render(page, dpi=180) == expected


@pytest.mark.parametrize("mode", ["edit", "add"])
def test_pdf_api_returns_400_before_large_render_and_remains_usable(
    database_api, monkeypatch, mode
):
    client, _ = database_api
    login_as(client)
    render = fake_png(monkeypatch)
    response = client.post(
        f"/api/admin/import-workspace/pdf-images?mode={mode}",
        files={"files": ("R8_1Q_A.pdf", pdf(huge=True), "application/pdf")},
        headers={"Origin": "http://testserver"},
    )
    assert response.status_code == 400
    assert "大きすぎる画像領域" in response.json()["detail"]
    render.assert_not_called()
    response = client.post(
        f"/api/admin/import-workspace/pdf-images?mode={mode}",
        files={"files": ("R8_1Q_A.pdf", pdf(), "application/pdf")},
        headers={"Origin": "http://testserver"},
    )
    assert response.status_code == 200
    assert response.json()["images"]
