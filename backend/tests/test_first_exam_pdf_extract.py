"""一次試験PDFの自動問題検出・切り出し機能のユニットテスト。"""

from pathlib import Path

import pymupdf
import pytest

from app.services.first_exam_pdf import (
    detect_first_exam_answer_pdf,
    detect_first_exam_pdf,
    extract_first_exam_answers_from_pdf,
    extract_first_exam_questions_from_pdf,
    infer_exam_info,
)
from app.services.pdf_image_gallery import extract_gallery


def test_infer_exam_info():
    info = infer_exam_info("令和3年度 1級土木施工管理技術検定 一次 問題A", "R3問題A.pdf")
    assert info["grade"] == 1
    assert info["year"] == 2021
    assert info["period"] == "A"

    info2 = infer_exam_info("令和5年度 2級土木施工管理技術検定 前期", "R5_2Q_zenki.pdf")
    assert info2["grade"] == 2
    assert info2["year"] == 2023
    assert info2["period"] == "前期"


def test_detect_and_extract_first_exam_pdf():
    pdf_path = Path(__file__).resolve().parents[2] / "１級１次　過去問題/R3/R3問題A.pdf"
    if not pdf_path.exists():
        pytest.skip("テスト用PDFが存在しません。")

    data = pdf_path.read_bytes()
    doc = pymupdf.open(stream=data, filetype="pdf")
    assert detect_first_exam_pdf(doc) is True

    # 抽出テスト（問題文画像＋選択肢1〜4画像の高精度切り出し）
    results = extract_first_exam_questions_from_pdf(data, "R3問題A.pdf")
    # 大半の問題で問題文＋選択肢1〜4の計5枚に正確に分割される
    assert len(results) >= 61 * 4
    assert results[0]["question_number"] == 1
    assert results[0]["target_label"] is None
    assert results[0]["name"] == "R3問題A_No001_問題.png"
    assert results[1]["target_label"] == "choice:1"
    assert results[4]["target_label"] == "choice:4"
    assert results[-1]["question_number"] == 61


def test_extract_gallery_integration():
    pdf_path = Path(__file__).resolve().parents[2] / "１級１次　過去問題/R3/R3問題A.pdf"
    if not pdf_path.exists():
        pytest.skip("テスト用PDFが存在しません。")

    data = pdf_path.read_bytes()
    # add モード（デフォルト）: 自動全問切り出し
    res = extract_gallery([("R3問題A.pdf", data)])
    assert len(res["images"]) >= 61 * 4
    assert res["images"][0]["question_number"] == 1
    assert "data_url" in res["images"][0]

    # edit モード: ページ単位切り出し
    res_edit = extract_gallery([("R3問題A.pdf", data)], mode="edit")
    assert len(res_edit["images"]) <= 40  # ページ数分（61問全切り出しではなく20ページ程度）
    assert res_edit["images"][0]["kind"] == "一次試験ページ"
    assert "p001.png" in res_edit["images"][0]["name"]
    assert "question_number" not in res_edit["images"][0]


def test_detect_and_extract_first_exam_answer_pdf():
    pdf_path = Path(__file__).resolve().parents[2] / "１級１次　過去問題/R6/R6 一級土木　一次試験回答.pdf"
    if not pdf_path.exists():
        pytest.skip("テスト用PDFが存在しません。")

    data = pdf_path.read_bytes()
    doc = pymupdf.open(stream=data, filetype="pdf")
    assert detect_first_exam_answer_pdf(doc, "R6 一級土木　一次試験回答.pdf") is True

    # 抽出テスト
    results = extract_first_exam_answers_from_pdf(data, "R6 一級土木　一次試験回答.pdf")
    assert len(results) >= 2  # 問題Aと問題Bの2表
    item_a = next(r for r in results if r["period"] == "A")
    assert item_a["answers"]["1"] == 4
    assert item_a["answers"]["2"] == 2
    assert "data_url" in item_a

