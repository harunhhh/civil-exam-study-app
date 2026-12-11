"""既存JSON状態の見直し情報を検証する。アプリやDBはimportしない。"""

import ast
import unittest
from pathlib import Path
from types import SimpleNamespace
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ROOT = Path(__file__).resolve().parents[1]


class QuizQuestion(BaseModel):
    question_id: int


class BlankResult(BaseModel):
    blank_id: int
    is_correct: bool


# app/schemas/quiz.py の Year と同じ定義（このテストはアプリを import しない）
Year = Annotated[int, Field(ge=2008)]

scope = {
    "Year": Year,
    "BaseModel": BaseModel,
    "ConfigDict": ConfigDict,
    "Field": Field,
    "model_validator": model_validator,
    "Literal": Literal,
    "QuizQuestion": QuizQuestion,
    "BlankResult": BlankResult,
}
tree = ast.parse((ROOT / "app/schemas/learning_session.py").read_text(encoding="utf-8"))
names = {"LearningStart", "LearningScore", "LearningReview", "LearningState"}
nodes = [n for n in tree.body if isinstance(n, ast.ClassDef) and n.name in names]
exec(compile(ast.Module(body=nodes, type_ignores=[]), __file__, "exec"), scope)  # noqa: S102
tree = ast.parse((ROOT / "app/services/learning_sessions.py").read_text(encoding="utf-8"))
advance = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "advance")
exec(compile(ast.Module(body=[advance], type_ignores=[]), __file__, "exec"), scope)  # noqa: S102
assignment = next(
    n
    for n in ast.walk(tree)
    if isinstance(n, ast.Assign) and ast.unparse(n.targets[0]) == "state.review[state.index]"
)
code = compile(ast.Module(body=[assignment], type_ignores=[]), __file__, "exec")


class LearningReviewTests(unittest.TestCase):
    def test_judged_result_and_answer_survive_advance_and_json_resume(self):
        state = scope["LearningState"](
            start=scope["LearningStart"](grade=2, mode="random"),
            questions=[QuizQuestion(question_id=1), QuizQuestion(question_id=2)],
            answers={1: "submitted"},
        )
        scope.update(
            state=state, graded=SimpleNamespace(results=[BlankResult(blank_id=1, is_correct=True)])
        )
        exec(code, scope)  # noqa: S102
        scope["advance"](state)
        self.assertEqual(state.answers, {})
        restored = scope["LearningState"].model_validate(state.model_dump(mode="json"))
        self.assertEqual(restored.index, 1)
        self.assertEqual(restored.review[0].answers, {1: "submitted"})
        self.assertTrue(restored.review[0].results[0].is_correct)

    def test_old_states_remain_readable_and_new_sessions_have_empty_review(self):
        state = scope["LearningState"](
            start=scope["LearningStart"](grade=2, mode="random"), questions=[]
        )
        raw = state.model_dump(mode="json")
        raw.pop("review")
        self.assertEqual(scope["LearningState"].model_validate(raw).review, {})


if __name__ == "__main__":
    unittest.main()
