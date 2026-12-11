"""2人の管理者が同時に書き込んだときの動きを、ファイルのSQLiteで検証する（すべて架空データ）。

メモリDB（StaticPool）は接続が1つなので同時に動かない。ここではファイルDBを使い、
2つのスレッドから同時にAPIを呼ぶ。競合は毎回は起きないので、何度か繰り返す。
"""

import threading
from functools import partial

import pytest
from conftest import create_test_question
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.db.base import Base
from app.db.session import get_db
from app.db.sqlite_foreign_keys import enable_sqlite_foreign_keys
from app.main import create_app
from app.models import User

REPEAT = 10
ORIGIN = {"Origin": "http://testserver"}


@pytest.fixture
def file_api(tmp_path, test_password_hash):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'app.db'}",
        connect_args={"timeout": 15, "check_same_thread": False},
    )
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    app = create_app()

    def test_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = test_db

    def add_admins(*emails):
        with Session(engine) as db:
            users = [
                User(login_id=e, name="架空管理者", role="admin", password_hash=test_password_hash)
                for e in emails
            ]
            db.add_all(users)
            db.commit()
            return [u.user_id for u in users]

    def login(email):
        client = TestClient(app)
        response = client.post(
            "/api/auth/login",
            json={"email": email, "password": "dummy-password!"},
            headers=ORIGIN,
        )
        assert response.status_code == 200, response.text
        return client

    yield engine, add_admins, login
    engine.dispose()


def together(first, second):
    """2つの呼び出しを同時に始め、両方の応答を返す。"""
    barrier = threading.Barrier(2)
    results = [None, None]

    def run(index, call):
        barrier.wait()
        results[index] = call()

    threads = [threading.Thread(target=run, args=(i, c)) for i, c in enumerate((first, second))]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return results


def admin_count(engine):
    with Session(engine) as db:
        return db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.role == "admin", User.deleted_at.is_(None))
        )


@pytest.mark.parametrize("action", ["delete", "demote"])
def test_two_admins_removing_each_other_keep_one_admin(file_api, action):
    engine, add_admins, login = file_api
    for i in range(REPEAT):
        a_mail, b_mail = f"a{i}{action}@example.com", f"b{i}{action}@example.com"
        a_id, b_id = add_admins(a_mail, b_mail)
        a, b = login(a_mail), login(b_mail)
        if action == "delete":
            responses = together(
                partial(a.delete, f"/api/admin/users/{b_id}", headers=ORIGIN),
                partial(b.delete, f"/api/admin/users/{a_id}", headers=ORIGIN),
            )
        else:
            responses = together(
                partial(
                    a.put,
                    f"/api/admin/users/{b_id}",
                    json={"email": b_mail, "name": "x", "role": "learner"},
                    headers=ORIGIN,
                ),
                partial(
                    b.put,
                    f"/api/admin/users/{a_id}",
                    json={"email": a_mail, "name": "x", "role": "learner"},
                    headers=ORIGIN,
                ),
            )
        codes = sorted(r.status_code for r in responses)
        assert admin_count(engine) == 1, codes
        # 外された人の要求は、先に通った方の変更が確定した時点により、
        # 400（最後の管理者）・401（ログイン状態が消された）・403（もう管理者ではない）のどれかになる
        assert codes[0] in (200, 204)
        assert codes[1] in (400, 401, 403)
        # 次の回のために、残った管理者を学習者に戻す
        with Session(engine) as db:
            for user in db.scalars(select(User).where(User.role == "admin")):
                user.role = "learner"
            db.commit()


def test_same_question_saved_at_once_with_same_version_keeps_one(file_api):
    """同じ時点の画面から2人が同時に保存すると、1人は200、もう1人は409になり、変更は混ざらない。"""
    _, add_admins, login = file_api
    add_admins("va@example.com", "vb@example.com")
    a, b = login("va@example.com"), login("vb@example.com")
    created = create_test_question(
        a,
        {
            "grade": 1,
            "year": 2031,
            "number": 1,
            "field_id": None,
            "text": "（ダミー）{{イ}}",
            "blanks": [{"label": "イ", "correct_answer": "あ"}],
        },
    )
    url = f"/api/admin/questions/{created['question_id']}"
    blank_id = created["blanks"][0]["blank_id"]
    for _ in range(REPEAT):
        version = a.get(url).json()["version"]

        def body(answer, version=version):
            return {
                **{k: created[k] for k in ("grade", "year", "number", "field_id", "text")},
                "blanks": [{"blank_id": blank_id, "label": "イ", "correct_answer": answer}],
                "version": version,
            }

        responses = together(
            partial(a.put, url, json=body("Aの正答"), headers=ORIGIN),
            partial(b.put, url, json=body("Bの正答"), headers=ORIGIN),
        )
        assert sorted(r.status_code for r in responses) == [200, 409]
        winner = next(r for r in responses if r.status_code == 200).json()
        current = a.get(url).json()
        assert current["blanks"][0]["correct_answer"] == winner["blanks"][0]["correct_answer"]
        assert current["version"] == version + 1


@pytest.mark.parametrize("target", ["users", "exam-dates"])
def test_same_user_or_exam_date_saved_at_once_with_same_version_keeps_one(file_api, target):
    _, add_admins, login = file_api
    add_admins(f"wa-{target}@example.com", f"wb-{target}@example.com")
    a, b = login(f"wa-{target}@example.com"), login(f"wb-{target}@example.com")
    if target == "users":
        created = a.post(
            "/api/admin/users",
            json={"email": "t@example.com", "name": "架空", "role": "learner", "password": "x" * 8},
            headers=ORIGIN,
        ).json()
        url = f"/api/admin/users/{created['user_id']}"
        base = {"email": "t@example.com", "role": "learner"}
        field = "name"
    else:
        created = a.post(
            "/api/admin/exam-dates",
            json={"name": "架空試験", "exam_date": "2030-07-01"},
            headers=ORIGIN,
        ).json()
        url = f"/api/admin/exam-dates/{created['exam_date_id']}"
        base = {"exam_date": "2030-07-01"}
        field = "name"
    version = created["version"]
    for _ in range(REPEAT):
        responses = together(
            partial(a.put, url, json={**base, field: "A", "version": version}, headers=ORIGIN),
            partial(b.put, url, json={**base, field: "B", "version": version}, headers=ORIGIN),
        )
        assert sorted(r.status_code for r in responses) == [200, 409]
        winner = next(r for r in responses if r.status_code == 200).json()
        assert winner["version"] == version + 1
        version = winner["version"]
