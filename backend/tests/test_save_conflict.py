"""編集画面を開いたあとに、ほかの人が先に保存していたら409にすることを検証（すべて架空データ）。"""

from conftest import create_test_question, login_as

ORIGIN = {"Origin": "http://testserver"}


def test_question_save_with_old_version_is_rejected(database_api):
    client, _ = database_api
    login_as(client)
    created = create_test_question(
        client,
        {
            "grade": 1,
            "year": 2030,
            "number": 1,
            "field_id": None,
            "text": "（ダミー）{{イ}}{{ロ}}",
            "blanks": [
                {"label": "イ", "correct_answer": "あ"},
                {"label": "ロ", "correct_answer": "い"},
            ],
        },
    )
    assert created["version"] == 1
    url = f"/api/admin/questions/{created['question_id']}"

    def body(answers, **extra):
        return {
            **{k: created[k] for k in ("grade", "year", "number", "field_id", "text")},
            "blanks": [
                {"blank_id": b["blank_id"], "label": b["label"], "correct_answer": answer}
                for b, answer in zip(created["blanks"], answers, strict=True)
            ],
            **extra,
        }

    # A が空欄イだけを直して保存すると、更新回数が増える（空欄だけの変更でも増える）
    saved = client.put(url, json=body(["Aの正答", "い"], version=1), headers=ORIGIN)
    assert saved.status_code == 200
    assert saved.json()["version"] == 2
    # 同じ時点の画面を開いていた B が空欄ロを直して保存すると、A の変更を消さずに409
    stale = client.put(url, json=body(["あ", "Bの正答"], version=1), headers=ORIGIN)
    assert stale.status_code == 409
    assert "ほかの人が先にこの内容を保存しました" in stale.json()["detail"]
    current = client.get(url).json()
    assert [b["correct_answer"] for b in current["blanks"]] == ["Aの正答", "い"]
    assert current["version"] == 2
    # 再読み込みした B は保存できる
    assert (
        client.put(url, json=body(["Aの正答", "Bの正答"], version=2), headers=ORIGIN).status_code
        == 200
    )
    # version を送らない（今の画面・取り込み）なら、比べずに保存し、更新回数は増える
    plain = client.put(url, json=body(["Aの正答", "Bの正答"]), headers=ORIGIN)
    assert plain.status_code == 200
    assert plain.json()["version"] == 4


def test_user_save_with_old_version_is_rejected(database_api):
    client, _ = database_api
    login_as(client)
    created = client.post(
        "/api/admin/users",
        json={
            "email": "edit@example.com",
            "name": "架空利用者",
            "role": "learner",
            "password": "dummy-password!",
        },
        headers=ORIGIN,
    ).json()
    assert created["version"] == 1
    url = f"/api/admin/users/{created['user_id']}"
    seen = {"email": "edit@example.com", "name": "架空利用者", "role": "learner", "version": 1}
    assert (
        client.put(url, json={**seen, "name": "Aが直した氏名"}, headers=ORIGIN).status_code == 200
    )
    stale = client.put(url, json={**seen, "role": "admin"}, headers=ORIGIN)
    assert stale.status_code == 409
    users = client.get("/api/admin/users").json()["items"]
    edited = next(u for u in users if u["user_id"] == created["user_id"])
    assert (edited["name"], edited["role"], edited["version"]) == ("Aが直した氏名", "learner", 2)
    # version を送らなければ今までどおり保存できる
    no_version = {k: v for k, v in seen.items() if k != "version"}
    assert client.put(url, json=no_version, headers=ORIGIN).status_code == 200


def test_exam_date_save_with_old_version_is_rejected(database_api):
    client, _ = database_api
    login_as(client)
    created = client.post(
        "/api/admin/exam-dates",
        json={"name": "架空試験", "exam_date": "2030-07-01"},
        headers=ORIGIN,
    ).json()
    assert created["version"] == 1
    url = f"/api/admin/exam-dates/{created['exam_date_id']}"
    seen = {"name": "架空試験", "exam_date": "2030-07-01", "version": 1}
    assert (
        client.put(url, json={**seen, "name": "Aが直した試験名"}, headers=ORIGIN).status_code == 200
    )
    stale = client.put(url, json={**seen, "exam_date": "2030-08-01"}, headers=ORIGIN)
    assert stale.status_code == 409
    saved = next(
        e
        for e in client.get("/api/admin/exam-dates").json()["items"]
        if e["exam_date_id"] == created["exam_date_id"]
    )
    assert (saved["name"], saved["exam_date"], saved["version"]) == (
        "Aが直した試験名",
        "2030-07-01",
        2,
    )
