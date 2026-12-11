from datetime import UTC, datetime

import pytest
from conftest import login_as
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.passwords import verify_password
from app.models import User

HEADER = "login_id,name,password,role\n"
ORIGIN = {"Origin": "http://testserver"}


def upload(client, text, preview=False, encoding="utf-8-sig", headers=None):
    return client.post(
        "/api/admin/users/csv-import" + ("?preview=true" if preview else ""),
        files={"file": ("users.csv", text.encode(encoding), "text/csv")},
        headers=ORIGIN if headers is None else headers,
    )


@pytest.mark.parametrize("encoding", ["utf-8-sig", "cp932"])
def test_preview_and_atomic_registration(database_api, encoding):
    client, engine = database_api
    login_as(client)
    csv = HEADER + 'ONE@example.com,"名前,一",password123,1\ntwo@example.com,名前二,password456,2\n'
    preview = upload(client, csv, True, encoding)
    assert preview.status_code == 200, preview.text
    assert [row["role"] for row in preview.json()["items"]] == ["admin", "learner"]
    assert "password123" not in preview.text
    with Session(engine) as db:
        assert len(db.scalars(select(User)).all()) == 2
    response = upload(client, csv, encoding=encoding)
    assert response.status_code == 200, response.text
    assert "password123" not in response.text
    with Session(engine) as db:
        user = db.scalar(select(User).where(User.login_id == "one@example.com"))
        assert user.name == "名前,一" and user.role == "admin"
        assert verify_password("password123", user.password_hash)
        assert len(db.scalars(select(User)).all()) == 4
    assert upload(client, csv).status_code == 400


@pytest.mark.parametrize(
    "bad",
    [
        "bad@example.com,名前,password123,3",
        "bad@example.com,名前,short,2",
        "invalid,名前,password123,2",
        "bad@example.com,,password123,2",
        "admin@example.com,名前,password123,2",
        "NEW@example.com,名前,password123,2",
        "other@elsewhere.com,名前,password123,2",
        "bad@example.com,名前,password123",
    ],
)
def test_invalid_row_saves_nothing(database_api, bad):
    client, engine = database_api
    login_as(client)
    response = upload(client, HEADER + "new@example.com,新規,password123,2\n" + bad)
    assert response.status_code == 400
    assert "3行目" in response.text
    assert "password123" not in response.text
    with Session(engine) as db:
        assert len(db.scalars(select(User)).all()) == 2


def test_deleted_duplicate_and_revalidation_after_preview(database_api):
    client, engine = database_api
    login_as(client)
    with Session(engine) as db:
        db.get(User, 2).deleted_at = datetime.now(UTC)
        db.commit()
    assert upload(client, HEADER + "learner@example.com,名前,password123,2").status_code == 400
    csv = HEADER + "new@example.com,名前,password123,2"
    assert upload(client, csv, True).status_code == 200
    assert upload(client, csv).status_code == 200
    assert upload(client, csv).status_code == 400
    with Session(engine) as db:
        assert db.get(User, 2).deleted_at is not None


def test_permissions_origin_and_file_limits(database_api):
    client, _ = database_api
    csv = HEADER + "new@example.com,名前,password123,2"
    assert upload(client, csv).status_code == 401
    login_as(client, "learner")
    assert upload(client, csv).status_code == 403
    login_as(client)
    assert upload(client, csv, headers={"Origin": "https://invalid.example"}).status_code == 403
    for invalid in ["", "wrong\n", HEADER, HEADER + '"unterminated', "x" * (1024 * 1024 + 1)]:
        assert upload(client, invalid).status_code == 400
    assert upload(client, HEADER + "a@example.com,名前,password123,2\n" * 501).status_code == 400


def test_failed_save_rolls_back_all_rows(database_api, monkeypatch):
    client, engine = database_api
    login_as(client)

    def fail_commit(db):
        db.flush()
        raise HTTPException(409, "競合しました。")

    monkeypatch.setattr("app.services.user_csv.commit", fail_commit)
    response = upload(
        client, HEADER + "a@example.com,名前,password123,1\nb@example.com,名前,password123,2"
    )
    assert response.status_code == 409
    with Session(engine) as db:
        assert len(db.scalars(select(User)).all()) == 2
