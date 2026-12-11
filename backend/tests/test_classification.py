"""問題の分類（大分類・小分類・確認状態）と小問の制約を、マイグレーション後の DB で確かめる。"""

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import SecretStr
from sqlalchemy import delete, func, insert, select
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.db.session import get_engine
from app.models import Blank, Field, Question, Subfield, SubQuestion


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(
        settings, "database_url", SecretStr(f"sqlite:///{(tmp_path / 'c.db').as_posix()}")
    )
    command.upgrade(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")), "head")
    yield get_engine()
    get_engine().dispose()
    get_engine.cache_clear()


def ids(engine: Engine, field_name: str, subfield_name: str | None = None) -> tuple[int, int]:
    with engine.connect() as conn:
        field_id = conn.scalar(select(Field.field_id).where(Field.name == field_name))
        subfield_id = conn.scalar(
            select(Subfield.subfield_id).where(
                Subfield.field_id == field_id, Subfield.name == subfield_name
            )
        )
    return field_id, subfield_id


def add_question(engine: Engine, number: int, **values) -> None:
    with engine.begin() as conn:
        conn.execute(
            insert(Question).values(grade=2, year=2023, number=number, text="（ダミー）", **values)
        )


def test_migration_inserts_guide_fields_and_book_subfields(engine: Engine) -> None:
    with engine.connect() as conn:
        names = conn.scalars(select(Field.name).order_by(Field.display_order)).all()
        per_field = dict(
            conn.execute(
                select(Field.name, func.count(Subfield.subfield_id))
                .outerjoin(Subfield)
                .group_by(Field.field_id)
            ).all()
        )
    assert names == [
        "施工計画", "土工", "コンクリート工", "品質管理",
        "出来形管理", "工程管理", "安全管理", "環境保全・建設副産物",
    ]  # fmt: skip
    assert sum(per_field.values()) == 97
    assert per_field["出来形管理"] == 0  # 問題集に当たる出題項目がない


def test_question_defaults_and_unclassified_question(engine: Engine) -> None:
    # 大分類を決めずに（要確認として）登録できる
    add_question(engine, 1, field_id=None)
    with engine.connect() as conn:
        row = conn.execute(
            select(Question.question_type, Question.classification_status, Question.field_id)
        ).one()
    assert tuple(row) == ("fill_in", "unchecked", None)


def test_subfield_must_belong_to_selected_field(engine: Engine) -> None:
    field_id, subfield_id = ids(engine, "土工", "盛土")
    other_field_id, _ = ids(engine, "安全管理")
    add_question(engine, 1, field_id=field_id, subfield_id=subfield_id)  # 正しい組み合わせ
    with pytest.raises(IntegrityError):
        add_question(engine, 2, field_id=other_field_id, subfield_id=subfield_id)


def test_subfield_without_field_is_rejected(engine: Engine) -> None:
    _, subfield_id = ids(engine, "土工", "盛土")
    with pytest.raises(IntegrityError):
        add_question(engine, 1, field_id=None, subfield_id=subfield_id)


@pytest.mark.parametrize(
    ("column", "value"), [("question_type", "experience"), ("classification_status", "done")]
)
def test_only_allowed_values(engine: Engine, column: str, value: str) -> None:
    field_id, _ = ids(engine, "土工")
    with pytest.raises(IntegrityError):
        add_question(engine, 1, field_id=field_id, **{column: value})


def test_used_subfield_cannot_be_deleted(engine: Engine) -> None:
    field_id, subfield_id = ids(engine, "土工", "盛土")
    add_question(engine, 1, field_id=field_id, subfield_id=subfield_id)
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(delete(Subfield).where(Subfield.subfield_id == subfield_id))


def test_unused_field_deletes_its_subfields(engine: Engine) -> None:
    field_id, _ = ids(engine, "工程管理")
    with engine.begin() as conn:
        conn.execute(delete(Field).where(Field.field_id == field_id))
        assert conn.scalar(select(func.count()).where(Subfield.field_id == field_id)) == 0


def test_deleting_sub_question_deletes_its_blanks(engine: Engine) -> None:
    field_id, _ = ids(engine, "土工")
    add_question(engine, 1, field_id=field_id)
    with engine.begin() as conn:
        question_id = conn.scalar(select(Question.question_id))
        conn.execute(insert(SubQuestion).values(question_id=question_id, number=1, text="⑴"))
        conn.execute(insert(SubQuestion).values(question_id=question_id, number=2, text="⑵"))
        first, second = conn.scalars(
            select(SubQuestion.sub_question_id).order_by(SubQuestion.number)
        ).all()
        conn.execute(
            insert(Blank).values(
                question_id=question_id, sub_question_id=first, label="イ", correct_answer="a"
            )
        )
        conn.execute(
            insert(Blank).values(
                question_id=question_id, sub_question_id=second, label="ロ", correct_answer="b"
            )
        )
        conn.execute(delete(SubQuestion).where(SubQuestion.sub_question_id == first))
        assert conn.scalars(select(Blank.label)).all() == ["ロ"]
        # 同じ大問に同じ番号の小問は作れない
        with pytest.raises(IntegrityError):
            conn.execute(insert(SubQuestion).values(question_id=question_id, number=2, text="x"))
