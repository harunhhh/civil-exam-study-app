"""学習開始の入力と出題条件をDBなしで検証する。直接実行用。"""

import ast
import unittest
from pathlib import Path
from types import SimpleNamespace
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

ROOT = Path(__file__).resolve().parents[1]
tree = ast.parse((ROOT / "app/schemas/learning_session.py").read_text(encoding="utf-8"))
node = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == "LearningStart")
# app/schemas/quiz.py の Year と同じ定義（このテストはアプリを import しない）
Year = Annotated[int, Field(ge=2008)]

scope = {
    "Year": Year,
    "BaseModel": BaseModel,
    "ConfigDict": ConfigDict,
    "Field": Field,
    "Literal": Literal,
    "model_validator": model_validator,
}
exec(compile(ast.Module(body=[node], type_ignores=[]), __file__, "exec"), scope)  # noqa: S102
LearningStart = scope["LearningStart"]


class LearningPeriodTests(unittest.TestCase):
    def test_allowed_and_legacy_periods(self):
        for grade, period in [(1, "A"), (1, "B"), (2, "前期"), (2, "後期"), (2, None)]:
            value = LearningStart(grade=grade, mode="random", examType="first", period=period)
            self.assertEqual(value.period, period)
        self.assertIsNone(LearningStart(grade=2, mode="random").period)

    def test_reject_mismatching_grade_and_second_exam(self):
        for grade, stage, period in [(2, "first", "A"), (1, "first", "前期"), (1, "second", "A")]:
            with self.assertRaises(ValidationError):
                LearningStart(grade=grade, mode="random", examType=stage, period=period)

    def test_period_is_passed_to_the_question_request(self):
        tree = ast.parse((ROOT / "app/services/learning_sessions.py").read_text(encoding="utf-8"))
        function = next(
            n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "start_learning"
        )
        assignment = next(
            n
            for n in function.body
            if isinstance(n, ast.Assign)
            and isinstance(n.targets[0], ast.Name)
            and n.targets[0].id == "request"
        )
        # request の前で求める years（年度の指定）も一緒に動かす
        before = function.body[: function.body.index(assignment)]
        prepare = [n for n in before if "years" in ast.unparse(n)]
        start = LearningStart(grade=2, mode="random", examType="first", period="後期")
        values = {"start": SimpleNamespace(**start.model_dump()), "QuizRequest": lambda **kw: kw}
        code = compile(ast.Module(body=[*prepare, assignment], type_ignores=[]), __file__, "exec")
        exec(code, values)  # noqa: S102
        self.assertEqual(values["request"]["period"], "後期")


if __name__ == "__main__":
    unittest.main()
