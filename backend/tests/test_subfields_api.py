"""小分類の管理 API を、サンプルデータの DB で確かめる。"""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import event, select

from app.core.config import settings
from app.db.session import get_engine
from app.main import app
from app.models import Field, Question, Subfield
from scripts import seed_demo

ORIGIN = {"Origin": "http://testserver"}
URL = "/api/admin/subfields"


def login(client: TestClient, email: str) -> TestClient:
    response = client.post(
        "/api/auth/login",
        json={"email": email, "password": seed_demo.DEMO_PASSWORD},
        headers=ORIGIN,
    )
    assert response.status_code == 200
    return client


@pytest.fixture
def admin(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    monkeypatch.setattr(
        settings, "database_url", SecretStr(f"sqlite:///{(tmp_path / 's.db').as_posix()}")
    )
    assert seed_demo.main([]) == 0
    yield login(TestClient(app), "admin@example.com")
    get_engine().dispose()
    get_engine.cache_clear()


def field_id(name: str) -> int:
    with get_engine().connect() as conn:
        return conn.scalar(select(Field.field_id).where(Field.name == name))


def subfield_id(name: str) -> int:
    with get_engine().connect() as conn:
        return conn.scalar(select(Subfield.subfield_id).where(Subfield.name == name))


def test_list_all_in_display_order(admin: TestClient) -> None:
    body = admin.get(URL).json()
    assert body["total"] == 97
    first = body["items"][0]
    assert (first["field"], first["theme"], first["name"]) == (
        "施工計画",
        "施工計画",
        "施工計画の立案",
    )
    doboku = admin.get(URL, params={"field_id": field_id("土工")}).json()["items"]
    assert [s["name"] for s in doboku][:3] == ["盛土", "切土", "表層処理工法"]
    assert {s["field"] for s in doboku} == {"土工"}


def test_list_does_not_select_field_per_subfield(admin: TestClient) -> None:
    """小分類が何件あっても、大分類の名前は 1 回の SELECT で読む（以前は小分類の数だけ出ていた）。"""
    engine = get_engine()
    statements: list[str] = []

    def capture(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)

    counts = {}
    event.listen(engine, "before_cursor_execute", capture)
    try:
        for per_page in (5, 500):
            statements.clear()
            body = admin.get(URL, params={"per_page": per_page}).json()
            counts[per_page] = sum("FROM fields" in s for s in statements)
    finally:
        event.remove(engine, "before_cursor_execute", capture)
    assert len(body["items"]) == 97
    assert counts == {5: 1, 500: 1}
    with engine.connect() as conn:
        expected = dict(conn.execute(select(Field.field_id, Field.name)).tuples().all())
    assert all(item["field"] == expected[item["field_id"]] for item in body["items"])


def test_create_and_duplicate_name(admin: TestClient) -> None:
    payload = {
        "field_id": field_id("出来形管理"),
        "theme": "出来形",
        "name": "（ダミー）寸法の測定",
    }
    created = admin.post(URL, json=payload, headers=ORIGIN)
    assert created.status_code == 201
    assert created.json()["field"] == "出来形管理"
    # 同じ大分類に同じ名前は作れない
    assert admin.post(URL, json=payload, headers=ORIGIN).status_code == 400
    # 別の大分類でも、ほかの小分類と同じ名前は作れない
    other = payload | {"field_id": field_id("品質管理")}
    rejected = admin.post(URL, json=other, headers=ORIGIN)
    assert rejected.status_code == 400
    assert "出来形管理" in rejected.json()["detail"]


def test_subfield_name_cannot_match_field_name(admin: TestClient) -> None:
    payload = {"field_id": field_id("土工"), "theme": "土工", "name": "安全管理"}
    rejected = admin.post(URL, json=payload, headers=ORIGIN)
    assert rejected.status_code == 400
    assert "大分類" in rejected.json()["detail"]
    # 名前の変更でも同じ
    sid = subfield_id("切土")
    renamed = admin.put(f"{URL}/{sid}", json=payload, headers=ORIGIN)
    assert renamed.status_code == 400


def test_field_name_cannot_match_subfield_name(admin: TestClient) -> None:
    created = admin.post("/api/admin/fields", json={"name": "盛土"}, headers=ORIGIN)
    assert created.status_code == 400
    assert "土工" in created.json()["detail"]
    renamed = admin.put(
        f"/api/admin/fields/{field_id('出来形管理')}",
        json={"name": "切土", "display_order": 1},
        headers=ORIGIN,
    )
    assert renamed.status_code == 400


def test_existing_duplicate_does_not_block_other_edits(admin: TestClient) -> None:
    # すでに大分類と同じ名前の小分類があっても、名前を変えない更新は止めない
    with get_engine().begin() as conn:
        fid = conn.scalar(select(Field.field_id).where(Field.name == "土工"))
        conn.execute(
            Subfield.__table__.insert().values(
                field_id=fid, theme="架空", name="安全管理", display_order=99
            )
        )
    sid = subfield_id("安全管理")
    payload = {"field_id": field_id("土工"), "theme": "架空（変更）", "name": "安全管理"}
    assert admin.put(f"{URL}/{sid}", json=payload, headers=ORIGIN).status_code == 200


def test_rename_and_move_unused(admin: TestClient) -> None:
    sid = subfield_id("切土")  # サンプルデータの問題は使っていない
    payload = {"field_id": field_id("工程管理"), "theme": "移動", "name": "切土（移動）"}
    response = admin.put(f"{URL}/{sid}", json=payload, headers=ORIGIN)
    assert response.status_code == 200
    assert (response.json()["field"], response.json()["name"]) == ("工程管理", "切土（移動）")


def test_used_subfield_cannot_move_or_be_deleted(admin: TestClient) -> None:
    sid = subfield_id("盛土")  # 2級 2023 問題2 が使っている
    payload = {"field_id": field_id("工程管理"), "theme": "盛土・切土", "name": "盛土"}
    assert admin.put(f"{URL}/{sid}", json=payload, headers=ORIGIN).status_code == 400
    # 名前だけなら変えられる
    renamed = payload | {"field_id": field_id("土工"), "name": "盛土（改名）"}
    assert admin.put(f"{URL}/{sid}", json=renamed, headers=ORIGIN).status_code == 200
    assert admin.delete(f"{URL}/{sid}", headers=ORIGIN).status_code == 400


def test_subfield_used_only_by_deleted_questions_can_be_deleted(admin: TestClient) -> None:
    sid = subfield_id("盛土")  # 2級 2023 問題2 が使っている
    with get_engine().begin() as conn:
        conn.execute(
            Question.__table__.update()
            .where(Question.subfield_id == sid)
            .values(deleted_at=datetime.now(UTC))
        )
        field_before = conn.scalar(select(Question.field_id).where(Question.subfield_id == sid))
    assert admin.delete(f"{URL}/{sid}", headers=ORIGIN).status_code == 204
    with get_engine().connect() as conn:
        row = conn.execute(
            select(Question.field_id, Question.subfield_id, Question.classification_note).where(
                Question.grade == 2, Question.year == 2023, Question.number == 2
            )
        ).one()
    # 大分類はそのまま、小分類だけ外れて、メモに残る
    assert (row.field_id, row.subfield_id) == (field_before, None)
    assert "小分類「盛土」を削除したため未分類にした" in row.classification_note


def test_delete_unused(admin: TestClient) -> None:
    sid = subfield_id("切土")
    assert admin.delete(f"{URL}/{sid}", headers=ORIGIN).status_code == 204
    assert subfield_id("切土") is None


def test_reorder_within_field(admin: TestClient) -> None:
    fid = field_id("環境保全・建設副産物")
    ids = [s["subfield_id"] for s in admin.get(URL, params={"field_id": fid}).json()["items"]]
    reordered = list(reversed(ids))
    response = admin.put(
        f"{URL}/order", json={"field_id": fid, "subfield_ids": reordered}, headers=ORIGIN
    )
    assert response.status_code == 200
    after = [s["subfield_id"] for s in admin.get(URL, params={"field_id": fid}).json()["items"]]
    assert after == reordered
    # 一覧と合わない並び順は断る
    response = admin.put(
        f"{URL}/order", json={"field_id": fid, "subfield_ids": ids[:-1]}, headers=ORIGIN
    )
    assert response.status_code == 409


def test_learner_cannot_use(admin: TestClient) -> None:
    learner = login(TestClient(app), "learner1@example.com")
    assert learner.get(URL).status_code == 403
