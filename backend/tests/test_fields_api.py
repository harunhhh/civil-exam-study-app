from datetime import UTC, datetime

from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Question

ORIGIN = {"Origin": "http://testserver"}


def test_field_order_duplicate_and_deleted_question_unclassified(database_api):
    client, engine = database_api
    login_as(client)
    first = client.post(
        "/api/admin/fields", json={"name": "架空Z", "display_order": 5}, headers=ORIGIN
    )
    assert first.status_code == 201
    field_id = first.json()["field_id"]
    assert (
        client.post("/api/admin/fields", json={"name": "架空Z"}, headers=ORIGIN).status_code == 400
    )
    assert (
        client.post(
            "/api/admin/fields", json={"name": "架空A", "display_order": 1}, headers=ORIGIN
        ).status_code
        == 201
    )
    assert client.get("/api/admin/fields").json()["items"][0]["name"] == "架空A"
    with Session(engine) as db:
        db.add(
            Question(
                grade=2,
                year=2023,
                number=1,
                field_id=field_id,
                text="架空",
                deleted_at=datetime.now(UTC),
            )
        )
        db.commit()
    # 削除済みの問題しか残っていなければ、問題を未分類に移して分野を消せる
    assert client.delete(f"/api/admin/fields/{field_id}", headers=ORIGIN).status_code == 204
    with Session(engine) as db:
        moved = db.scalar(select(Question).where(Question.text == "架空"))
        assert moved.field_id is None and moved.subfield_id is None
        assert "大分類「架空Z」を削除したため未分類にした" in moved.classification_note
        assert moved.version == 2
    login_as(client, "learner")
    assert client.get("/api/admin/fields").status_code == 403


def test_field_with_active_question_cannot_be_deleted(database_api):
    client, engine = database_api
    login_as(client)
    field_id = client.post("/api/admin/fields", json={"name": "架空Y"}, headers=ORIGIN).json()[
        "field_id"
    ]
    with Session(engine) as db:
        db.add_all(
            [
                Question(grade=2, year=2023, number=1, field_id=field_id, text="利用中"),
                Question(
                    grade=2,
                    year=2023,
                    number=2,
                    field_id=field_id,
                    text="削除済み",
                    deleted_at=datetime.now(UTC),
                ),
            ]
        )
        db.commit()
    rejected = client.delete(f"/api/admin/fields/{field_id}", headers=ORIGIN)
    assert rejected.status_code == 400 and "問題が残っている" in rejected.json()["detail"]
    with Session(engine) as db:
        # 消せなかったときは、削除済みの問題の分類も変えない
        kept = db.scalar(select(Question).where(Question.text == "削除済み"))
        assert kept.field_id == field_id and kept.version == 1


def test_field_update_and_remove_unused(database_api):
    client, _ = database_api
    login_as(client)
    field_id = client.post("/api/admin/fields", json={"name": "架空"}, headers=ORIGIN).json()[
        "field_id"
    ]
    assert (
        client.put(
            f"/api/admin/fields/{field_id}",
            json={"name": "変更", "display_order": 2},
            headers=ORIGIN,
        ).json()["name"]
        == "変更"
    )
    assert client.delete(f"/api/admin/fields/{field_id}", headers=ORIGIN).status_code == 204
    assert client.delete(f"/api/admin/fields/{field_id}", headers=ORIGIN).status_code == 404


def test_order_is_complete_and_atomic(database_api):
    client, _ = database_api
    assert (
        client.put("/api/admin/fields/order", json={"field_ids": []}, headers=ORIGIN).status_code
        == 401
    )
    login_as(client)
    ids = [
        client.post("/api/admin/fields", json={"name": name}, headers=ORIGIN).json()["field_id"]
        for name in ["架空A", "架空B", "架空C"]
    ]
    saved = client.put("/api/admin/fields/order", json={"field_ids": ids[::-1]}, headers=ORIGIN)
    assert saved.status_code == 200
    assert [row["field_id"] for row in saved.json()["items"]] == ids[::-1]
    assert [row["display_order"] for row in saved.json()["items"]] == [0, 1, 2]
    for invalid in [ids[:2], [ids[0], ids[0], ids[2]], ids + [999]]:
        assert (
            client.put(
                "/api/admin/fields/order", json={"field_ids": invalid}, headers=ORIGIN
            ).status_code
            == 409
        )
        assert [row["field_id"] for row in client.get("/api/admin/fields").json()["items"]] == ids[
            ::-1
        ]
    login_as(client, "learner")
    assert (
        client.put("/api/admin/fields/order", json={"field_ids": ids}, headers=ORIGIN).status_code
        == 403
    )
