"""混在する空欄の判定だけをASTから取り出し、DB接続なしで検証する。"""

import ast
import unittest
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
tree = ast.parse((ROOT / "app/services/learning_sessions.py").read_text(encoding="utf-8"))
function = next(
    n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "is_self_assessed_unit"
)
function.returns = None
function.args.args[0].annotation = None
scope = {"SELF_ASSESSED_TYPES": {"short_answer", "correction"}}
exec(compile(ast.Module(body=[function], type_ignores=[]), __file__, "exec"), scope)  # noqa: S102
tree = ast.parse((ROOT / "app/services/answers.py").read_text(encoding="utf-8"))
loop = next(
    n
    for n in ast.walk(tree)
    if isinstance(n, ast.For)
    and isinstance(n.target, ast.Name)
    and n.target.id == "blank"
    and isinstance(n.iter, ast.Name)
    and n.iter.id == "blanks"
)
condition = next(n for n in loop.body if isinstance(n, ast.If))
code = compile(ast.Module(body=[condition], type_ignores=[]), __file__, "exec")


class MixedGradingTests(unittest.TestCase):
    def test_any_free_blank_enables_self_assessment(self):
        question = SimpleNamespace(
            question_type="short_answer",
            blanks=[SimpleNamespace(choices=["A"]), SimpleNamespace(choices=[])],
        )
        self.assertTrue(scope["is_self_assessed_unit"](question))
        question.blanks.pop()
        self.assertFalse(scope["is_self_assessed_unit"](question))

    def test_choice_result_cannot_be_overridden_by_self_judgment(self):
        for pending in [False, True]:
            values = {
                "blank": SimpleNamespace(blank_id=1, correct_answer="A"),
                "answer": "B",
                "judged": {1: True},
                "choice_ids": {1},
                "alternatives": {},
                "pending": pending,
            }
            exec(code, values)  # noqa: S102
            self.assertFalse(values["correct"])
        values.update(choice_ids=set(), pending=False)
        exec(code, values)  # noqa: S102
        self.assertTrue(values["correct"])
        values["pending"] = True
        exec(code, values)  # noqa: S102
        self.assertIsNone(values["correct"])


if __name__ == "__main__":
    unittest.main()
