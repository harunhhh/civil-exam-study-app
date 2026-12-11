"""DBをロードせず、CSV解析の実関数を単独検証する。直接実行も可能。"""

import ast
import csv
import importlib.util
import io
import re
import unittest
from pathlib import Path

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("csv_schema_only", ROOT / "app/schemas/first_exam.py")
schema = importlib.util.module_from_spec(spec)
spec.loader.exec_module(schema)
tree = ast.parse((ROOT / "app/routers/first_exam_questions.py").read_text(encoding="utf-8"))
names = {"extract_choices_and_alts", "_infer_period", "parse_first_exam_csv_content"}
nodes = [
    n
    for n in tree.body
    if isinstance(n, ast.FunctionDef)
    and n.name in names
    or isinstance(n, ast.Assign)
    and any(isinstance(t, ast.Name) and t.id == "_LEGACY_CHOICE_SPLIT_RE" for t in n.targets)
]
for node in nodes:
    if isinstance(node, ast.FunctionDef):
        node.returns = None
        for arg in node.args.args:
            arg.annotation = None
namespace = {
    "re": re,
    "csv": csv,
    "io": io,
    "HTTPException": HTTPException,
    "FirstExamCsvPreviewItem": schema.FirstExamCsvPreviewItem,
    "FirstExamCsvPreviewResponse": schema.FirstExamCsvPreviewResponse,
}
exec(  # noqa: S102 - 固定したリポジトリ内のASTだけを実行し、DBのimportを避ける。
    compile(ast.fix_missing_locations(ast.Module(body=nodes, type_ignores=[])), __file__, "exec"),
    namespace,
)


class NoDatabase:
    def __getattr__(self, name):
        raise AssertionError(f"DB access forbidden: {name}")


def csv_text(rows):
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


class CsvValidationTests(unittest.TestCase):
    def parse(self, answer=None, **changes):
        row = {
            "grade": "2",
            "year": "2025",
            "period": "前期",
            "number": "1",
            "text": "架空問題",
            "choice_1": "一",
            "choice_2": "二",
            "choice_3": "三",
            "choice_4": "四",
            "correct_choice": "2",
        }
        row.update(changes)
        return namespace["parse_first_exam_csv_content"](
            csv_text([row]),
            NoDatabase(),
            answer_text=csv_text(answer) if answer else None,
        )

    def test_valid_and_multiple_answers(self):
        self.assertEqual(self.parse().valid_rows, 1)
        item = self.parse(correct_choice="２、３", alt_choices="3/4/2").items[0]
        self.assertTrue(item.is_valid)
        self.assertEqual((item.correct_choice, item.alt_choices), (2, "3,4"))

    def test_symbol_and_text_answers(self):
        for raw, expected in [
            ("⑴Sr = (V_w / V_v) × 100", 1),
            ("⑵P1 ＝ 20 kN", 2),
            ("⑶土の圧密試験", 3),
            ("⑷図（4）：両端で0", 4),
            ("(1) 選択肢テキスト", 1),
            ("（2）選択肢テキスト", 2),
            ("3: 選択肢テキスト", 3),
            ("4. 選択肢テキスト", 4),
        ]:
            with self.subTest(raw=raw):
                item = self.parse(correct_choice=raw).items[0]
                self.assertTrue(item.is_valid)
                self.assertEqual(item.correct_choice, expected)

    def test_reject_invalid_tokens_in_either_column(self):
        for correct, alt in [("10", ""), ("2024", ""), ("1.2", ""), ("1", "50"), ("", "2")]:
            with self.subTest(correct=correct, alt=alt):
                self.assertEqual(self.parse(correct_choice=correct, alt_choices=alt).valid_rows, 0)

    def test_empty_text_allowed_with_image_file(self):
        # 画像ファイルがあれば、問題文（text）が空でも有効
        result_with_image = self.parse(text="", image_file="test_figure.png")
        self.assertEqual(result_with_image.valid_rows, 1)
        self.assertTrue(result_with_image.items[0].is_valid)

        # 画像も問題文も空の場合は無効
        result_without_image = self.parse(text="", image_file="")
        self.assertEqual(result_without_image.valid_rows, 0)
        self.assertFalse(result_without_image.items[0].is_valid)
        self.assertTrue(
            any("問題文（text）または画像ファイル" in err for err in result_without_image.items[0].errors)
        )

    def test_period_mismatch_never_uses_other_answer_even_with_inline_answer(self):
        answer = [
            {"grade": "2", "year": "2025", "period": "後期", "number": "1", "correct_choice": "4"}
        ]
        for inline in ["", "2"]:
            result = self.parse(answer, correct_choice=inline)
            self.assertEqual(result.valid_rows, 0)
            self.assertTrue(any("期が一致" in error for error in result.items[0].errors))

    def test_exact_match_wins_and_single_unspecified_period_is_compatible(self):
        answer = [
            {"grade": "2", "year": "2025", "period": p, "number": "1", "correct_choice": c}
            for p, c in [("後期", "4"), ("前期", "3")]
        ]
        self.assertEqual(self.parse(answer).items[0].correct_choice, 3)
        answer[0]["period"] = ""
        self.assertEqual(self.parse(answer[:1]).items[0].correct_choice, 4)

    def test_ambiguous_or_duplicate_answers_are_invalid(self):
        answer = [
            {"grade": "2", "year": "2025", "period": p, "number": "1", "correct_choice": "3"}
            for p in ["前期", "後期"]
        ]
        self.assertEqual(self.parse(answer, period="").valid_rows, 0)
        self.assertEqual(self.parse([answer[0], answer[0]]).valid_rows, 0)


if __name__ == "__main__":
    unittest.main()
