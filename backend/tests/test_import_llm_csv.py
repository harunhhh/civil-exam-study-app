"""LLM で書き起こした CSV の取り込み（scripts/import_llm_csv.py）を検証する。すべて架空データ。"""

import shutil
from pathlib import Path

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.models import (
    AltAnswer,
    Blank,
    Choice,
    Explanation,
    Field,
    KeyPoint,
    Question,
    QuestionImage,
    Subfield,
    SubQuestion,
)
from app.schemas.questions import QuestionInput
from app.schemas.quiz import QuizRequest
from app.services.quiz import _matches_new_conditions
from scripts.check_llm_csv import ANSWER_COLUMNS, FIELD_LIST, QUESTION_COLUMNS, SUBFIELDS
from scripts.import_llm_csv import run

SAMPLES = Path(__file__).resolve().parents[2] / "docs" / "import" / "samples"


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        # 分類の初期データ（マイグレーションと同じ一覧）を入れる
        for order, name in enumerate(FIELD_LIST, start=1):
            field = Field(name=name, display_order=order)
            session.add(field)
            session.flush()
            for sub_order, sub_name in enumerate(sorted(SUBFIELDS.get(name, ())), start=1):
                session.add(
                    Subfield(
                        field_id=field.field_id,
                        theme="架空",
                        name=sub_name,
                        display_order=sub_order,
                    )
                )
        session.commit()
        yield session
    engine.dispose()


def question(db, grade, number):
    return db.scalar(
        select(Question).where(
            Question.grade == grade, Question.year == 2023, Question.number == number
        )
    )


def blanks_of(db, q):
    return db.scalars(
        select(Blank).where(Blank.question_id == q.question_id).order_by(Blank.blank_id)
    ).all()


def count(db, model):
    return db.scalar(select(func.count()).select_from(model))


def test_samples_are_imported_by_type(db):
    result = run(db, [str(SAMPLES)])
    # 経験記述（2級 問題1）は入れない
    assert any("問題1: 経験記述" in line for line in result.skipped)
    assert len(result.imported) == 4 and not result.updated

    fill_in = question(db, 2, 2)
    assert fill_in.question_type == "fill_in"
    assert fill_in.exam_section == "required"
    assert fill_in.source.startswith("dummy_second_questions_2kyu.pdf")
    assert fill_in.field_id is not None and fill_in.subfield_id is not None
    labels = [b.label for b in blanks_of(db, fill_in)]
    assert labels == ["イ", "ロ", "ハ", "ニ", "ホ"]
    # 2級の語群は、すべての空欄の選択肢になる
    first = blanks_of(db, fill_in)[0]
    choices = db.scalars(select(Choice.text).where(Choice.blank_id == first.blank_id)).all()
    assert "ダミー語句A" in choices and len(choices) > 1
    subs = db.scalars(
        select(SubQuestion.number).where(SubQuestion.question_id == fill_in.question_id)
    ).all()
    assert sorted(subs) == [1, 2, 3, 4]

    short = question(db, 2, 3)
    assert short.question_type == "short_answer"
    (model_answer,) = blanks_of(db, short)
    assert model_answer.label == "⑴"
    assert model_answer.answer_count == 2
    points = db.scalars(
        select(KeyPoint.text)
        .where(KeyPoint.blank_id == model_answer.blank_id)
        .order_by(KeyPoint.display_order)
    ).all()
    assert len(points) == 2

    # 1級は語群がないので記入式（選択肢なし）。別解は alt_answers に入る
    grade1 = question(db, 1, 4)
    assert grade1.exam_section == "elective_1"
    grade1_blanks = blanks_of(db, grade1)
    assert count(db, Choice) == 5 * len(choices)  # 選択肢は2級の5空欄の分だけ
    alts = db.scalars(
        select(AltAnswer.text).where(AltAnswer.blank_id.in_([b.blank_id for b in grade1_blanks]))
    ).all()
    assert "だみー語句C" in alts
    assert question(db, 1, 7).question_type == "correction"


def test_reimport_updates_without_duplicates_and_keeps_status(db):
    run(db, [str(SAMPLES)])
    explanations = count(db, Explanation)
    blanks = count(db, Blank)
    assert explanations > 0
    q = question(db, 2, 2)
    q.classification_status = "checked"
    db.commit()

    result = run(db, [str(SAMPLES)])
    assert len(result.updated) == 4 and not result.imported
    # 同じ解説・空欄は増えない。画面で確認済みにした状態は残る
    assert count(db, Explanation) == explanations
    assert count(db, Blank) == blanks
    assert question(db, 2, 2).classification_status == "checked"


def test_figure_without_image_needs_review(db, tmp_path):
    folder = tmp_path / "csv"
    shutil.copytree(SAMPLES, folder)
    path = folder / "R5_1級_問題.csv"
    # 図はあるが、画像はまだ切り出していない（image_file が空）
    path.write_text(
        path.read_text(encoding="utf-8-sig").replace('"R5_1級_問題4_図1.png"', '""'),
        encoding="utf-8-sig",
    )
    run(db, [str(folder)])
    with_figure = question(db, 1, 4)
    assert with_figure.classification_status == "needs_review"
    assert "図：p.3 図-1" in with_figure.classification_note
    assert (
        db.scalars(
            select(QuestionImage).where(QuestionImage.question_id == with_figure.question_id)
        ).all()
        == []
    )


def test_image_file_becomes_question_image(db):
    run(db, [str(SAMPLES)])
    with_image = question(db, 1, 4)
    paths = db.scalars(
        select(QuestionImage.image_path).where(QuestionImage.question_id == with_image.question_id)
    ).all()
    assert paths == ["images/R5_1級_問題4_図1.png"]
    assert with_image.classification_status == "unchecked"


def test_csv_errors_import_nothing(db, tmp_path):
    folder = tmp_path / "csv"
    shutil.copytree(SAMPLES, folder)
    path = folder / "R5_2級_答え.csv"
    path.write_text(
        path.read_text(encoding="utf-8-sig").replace('"ダミー語句A"', '"語群にない語"'),
        encoding="utf-8-sig",
    )
    with pytest.raises(ValueError, match="取り込みませんでした"):
        run(db, [str(folder)])
    assert count(db, Question) == 0


def test_dry_run_writes_nothing(db):
    result = run(db, [str(SAMPLES)], dry_run=True)
    assert len(result.imported) == 4
    assert count(db, Question) == 0


def test_short_answer_input_does_not_need_markers():
    payload = QuestionInput(
        grade=2,
        year=2023,
        number=3,
        field_id=None,
        text="（ダミー）留意事項を2つ記述しなさい。",
        question_type="short_answer",
        blanks=[{"label": "解答", "correct_answer": "（ダミー）" + "あ" * 600, "answer_count": 2}],
    )
    assert payload.blanks[0].answer_count == 2


def test_quiz_skips_short_answer_unless_requested():
    class Record:
        subfield_id = None
        question_type = "short_answer"

    default = QuizRequest(grade=2, years=[2023], fields=[], count=5)
    assert not _matches_new_conditions(Record(), default)
    requested = QuizRequest(
        grade=2, years=[2023], fields=[], count=5, question_types=["short_answer"]
    )
    assert _matches_new_conditions(Record(), requested)


def test_written_label_has_no_choices(db, tmp_path):
    """穴埋めの中の記述の設問（記述1）は、選択肢を付けずに答える数・採点のポイントを持つ。"""
    folder = tmp_path / "csv"
    folder.mkdir()
    qcols = ",".join(f'"{c}"' for c in QUESTION_COLUMNS)
    acols = ",".join(f'"{c}"' for c in ANSWER_COLUMNS)

    def line(columns, values):
        return ",".join(f'"{values.get(c, "")}"' for c in columns)

    base = {
        "grade": "2",
        "year": "2014",
        "number": "2",
        "category": "穴埋め",
        "exam_section": "必須問題",
        "field": "土工",
    }
    questions = [
        {
            **base,
            "sub_number": "0",
            "text": "（ダミー）次の〔設問1〕、〔設問2〕に答えなさい。",
            "word_bank": "あ｜い",
        },
        {**base, "sub_number": "1", "text": "（ダミー）盛土の{{イ}}。"},
        {
            **base,
            "sub_number": "2",
            "text": "（ダミー）〔設問2〕留意点を2つ記述しなさい。{{記述1}}",
        },
    ]
    keys = {k: base[k] for k in ("grade", "year", "number")}
    answers = [
        {**keys, "sub_number": "1", "label": "イ", "correct_answer": "あ"},
        {
            **keys,
            "sub_number": "2",
            "label": "記述1",
            "correct_answer": "（ダミー）解答例",
            "answer_count": "2",
            "key_points": "要点1｜要点2",
        },
    ]
    (folder / "H26_2級_問題.csv").write_text(
        "\n".join([qcols, *(line(QUESTION_COLUMNS, r) for r in questions)]) + "\n",
        encoding="utf-8-sig",
    )
    (folder / "H26_2級_答え.csv").write_text(
        "\n".join([acols, *(line(ANSWER_COLUMNS, r) for r in answers)]) + "\n",
        encoding="utf-8-sig",
    )
    run(db, [str(folder)])
    q = db.scalar(select(Question).where(Question.year == 2014))
    assert q.question_type == "fill_in"
    written = db.scalar(
        select(Blank).where(Blank.question_id == q.question_id, Blank.label == "記述1")
    )
    assert written.answer_count == 2
    assert (
        db.scalar(
            select(func.count()).select_from(Choice).where(Choice.blank_id == written.blank_id)
        )
        == 0
    )
    assert (
        db.scalar(
            select(func.count()).select_from(KeyPoint).where(KeyPoint.blank_id == written.blank_id)
        )
        == 2
    )
    first = db.scalar(select(Blank).where(Blank.question_id == q.question_id, Blank.label == "イ"))
    assert (
        db.scalar(select(func.count()).select_from(Choice).where(Choice.blank_id == first.blank_id))
        == 2
    )
