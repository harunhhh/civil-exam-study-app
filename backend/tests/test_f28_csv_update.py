"""F28: 問題データのCSV（問題・答え）の更新日時（updated_at）および上書き保存のテスト。"""

import csv
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from sqlalchemy.orm import Session

from app.models import Blank, Field, Question, SubQuestion
from app.schemas.import_workspace import CsvExportCandidate, CsvExportRequest
from app.schemas.questions import BlankInput, QuestionInput, SubQuestionInput
from app.services.csv_export import export_pair
from scripts.check_llm_csv import (
    ANSWER_COLUMNS,
    OPTIONAL_ANSWER_COLUMNS,
    OPTIONAL_QUESTION_COLUMNS,
    QUESTION_COLUMNS,
    check,
)
from scripts.sync_db_to_csv import sync_questions_to_csv

JST = timezone(timedelta(hours=9))


def test_check_llm_csv_accepts_updated_at():
    """check_llm_csv が updated_at / 更新日時 列を許容すること。"""
    assert "updated_at" in OPTIONAL_QUESTION_COLUMNS
    assert "updated_at" in OPTIONAL_ANSWER_COLUMNS
    assert "更新日時" in OPTIONAL_QUESTION_COLUMNS
    assert "更新日時" in OPTIONAL_ANSWER_COLUMNS

    with TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        q_path = tmp_path / "R5_2級_問題.csv"
        a_path = tmp_path / "R5_2級_答え.csv"

        now_str = "2026-10-28 10:00:00"
        # 問題CSV（末尾に updated_at）
        q_cols = [*QUESTION_COLUMNS, "updated_at"]
        q_rows = [
            {
                "grade": "2",
                "year": "2023",
                "number": "1",
                "sub_number": "0",
                "category": "穴埋め",
                "exam_section": "必須問題",
                "field": "土工",
                "subfield": "",
                "text": "盛土の締固め管理に関する次の文章を読み、(1)の問いに答えよ。",
                "word_bank": "工法規定方式｜品質規定方式",
                "figure": "",
                "image_file": "",
                "answer_sheet": "",
                "source": "dummy_second_questions_2kyu.pdf p.1",
                "note": "",
                "checked_by": "照合者A",
                "updated_at": now_str,
            },
            {
                "grade": "2",
                "year": "2023",
                "number": "1",
                "sub_number": "1",
                "category": "穴埋め",
                "exam_section": "必須問題",
                "field": "土工",
                "subfield": "",
                "text": "盛土材料の敷均し厚さや締固め機械を規定する方式を{{イ}}という。",
                "word_bank": "",
                "figure": "",
                "image_file": "",
                "answer_sheet": "",
                "source": "",
                "note": "",
                "checked_by": "",
                "updated_at": now_str,
            },
        ]
        with open(q_path, "w", encoding="utf-8-sig", newline="") as f:
            w = csv.DictWriter(f, fieldnames=q_cols)
            w.writeheader()
            w.writerows(q_rows)

        # 答えCSV（末尾に updated_at）
        a_cols = [*ANSWER_COLUMNS, "updated_at"]
        a_rows = [
            {
                "grade": "2",
                "year": "2023",
                "number": "1",
                "sub_number": "1",
                "label": "イ",
                "correct_answer": "工法規定方式",
                "alt_answers": "",
                "underlined": "",
                "answer_count": "",
                "key_points": "",
                "explanation": "機械や層厚を規定する方式。",
                "source": "dummy_second_answers_2kyu.pdf p.1",
                "note": "",
                "updated_at": now_str,
            }
        ]
        with open(a_path, "w", encoding="utf-8-sig", newline="") as f:
            w = csv.DictWriter(f, fieldnames=a_cols)
            w.writeheader()
            w.writerows(a_rows)

        # check_llm_csv でチェック
        report = check([str(q_path), str(a_path)])
        assert report.errors == [], f"Errors: {report.errors}"


def test_csv_export_includes_updated_at(database_api):
    """csv_export が updated_at 列を含めて出力すること。"""
    _, engine = database_api

    with Session(engine) as db:
        field = Field(field_id=1, name="土工", display_order=1)
        db.add(field)
        db.commit()

        q_input = QuestionInput(
            grade=2,
            year=2023,
            number=1,
            question_type="fill_in",
            exam_section="required",
            field_id=1,
            text="前文テキスト",
            source="テスト出典",
            classification_note="テストメモ",
            sub_questions=[SubQuestionInput(number=1, text="小問1テキスト{{イ}}")],
            blanks=[
                BlankInput(
                    label="イ",
                    correct_answer="正解語句",
                    sub_question_number=1,
                    choices=["正解語句", "別語句"],
                )
            ],
        )

        request = CsvExportRequest(
            candidates=[
                CsvExportCandidate(
                    question=q_input,
                    explanations={"イ": "解説テキスト"},
                )
            ]
        )

        res = export_pair(db, request)
        assert "updated_at" in res["question_csv"].splitlines()[0]
        assert "updated_at" in res["answer_csv"].splitlines()[0]
        # 更新日時が含まれていること
        assert "202" in res["question_csv"]
        assert "202" in res["answer_csv"]


def test_sync_db_to_csv_overwrites_with_updated_at(database_api):
    """sync_questions_to_csv が DB データから CSV を更新日時付きで上書き保存すること。"""
    _, engine = database_api

    with Session(engine) as db:
        field = Field(field_id=1, name="土工", display_order=1)
        db.add(field)
        now = datetime.now(UTC)
        q = Question(
            question_id=10,
            grade=2,
            year=2023,
            number=1,
            question_type="fill_in",
            exam_section="required",
            field_id=1,
            text="盛土の締固めに関する問題。",
            source="問題出典PDF",
            classification_note="分類メモ",
            created_at=now,
        )
        db.add(q)
        db.flush()

        sq = SubQuestion(
            sub_question_id=11,
            question_id=10,
            number=1,
            text="締固め機械を規定する方式を{{イ}}という。",
        )
        db.add(sq)
        db.flush()

        b = Blank(
            blank_id=12,
            question_id=10,
            sub_question_id=11,
            label="イ",
            correct_answer="工法規定方式",
        )
        db.add(b)
        db.commit()

        with TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            q_csv = tmp_path / "R5_2級_問題.csv"
            a_csv = tmp_path / "R5_2級_答え.csv"

            # 過去の古いCSVが存在していると仮定（古いupdated_at入り）
            q_csv.write_text("dummy", encoding="utf-8")
            a_csv.write_text("dummy", encoding="utf-8")

            test_now = datetime(2026, 10, 28, 10, 30, 0, tzinfo=JST)
            res = sync_questions_to_csv(db, 2, 2023, q_csv, a_csv, now=test_now)

            assert res["question_count"] == 2  # sub 0 + sub 1
            assert res["answer_count"] == 1
            assert res["updated_at"] == "2026-10-28 10:30:00"

            # 上書きされたCSVの内容を検証
            q_text = q_csv.read_text(encoding="utf-8-sig")
            a_text = a_csv.read_text(encoding="utf-8-sig")

            assert "2026-10-28 10:30:00" in q_text
            assert "2026-10-28 10:30:00" in a_text
            assert "工法規定方式" in a_text
            assert "盛土の締固めに関する問題。" in q_text

            # check_llm_csv で整合性検証
            report = check([str(q_csv), str(a_csv)])
            assert report.errors == [], f"check_llm_csv errors: {report.errors}"

            # dry-run の検証: ファイルが変更されないこと
            test_dry_now = datetime(2026, 10, 28, 11, 0, 0, tzinfo=JST)
            dry_res = sync_questions_to_csv(
                db, 2, 2023, q_csv, a_csv, dry_run=True, now=test_dry_now
            )
            assert dry_res["dry_run"] is True
            # ファイルの内容は更新されていないこと
            assert "2026-10-28 11:00:00" not in q_csv.read_text(encoding="utf-8-sig")
