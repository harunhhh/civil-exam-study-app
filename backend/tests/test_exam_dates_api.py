from datetime import UTC, date, datetime

from conftest import login_as

from app.services import exam_dates

HEADERS = {"Origin": "http://testserver"}


def test_exam_dates_today_past_and_no_future(database_api, monkeypatch):
    client, _ = database_api
    monkeypatch.setattr(exam_dates, "today_in_japan", lambda: date(2026, 10, 13))
    assert client.get("/api/exam-dates/next").status_code == 401
    login_as(client)
    assert client.get("/api/exam-dates/next").json() is None
    for day in ["2026-10-12", "2026-10-13", "2026-11-01"]:
        result = client.post(
            "/api/admin/exam-dates", json={"name": "架空試験", "exam_date": day}, headers=HEADERS
        )
        assert result.status_code == 201
    nearest = client.get("/api/exam-dates/next").json()
    assert nearest["days_remaining"] == 0 and nearest["exam_date"] == "2026-10-13"
    assert (
        client.post(
            "/api/admin/exam-dates",
            json={"name": "架空試験", "exam_date": "2026-10-13"},
            headers=HEADERS,
        ).status_code
        == 400
    )
    assert (
        client.delete(
            f"/api/admin/exam-dates/{nearest['exam_date_id']}", headers=HEADERS
        ).status_code
        == 204
    )
    assert client.get("/api/exam-dates/next").json()["days_remaining"] == 19
    login_as(client, "learner")
    assert client.get("/api/exam-dates/next").status_code == 200
    assert client.get("/api/admin/exam-dates").status_code == 403


def test_japan_date_changes_at_utc_1500():
    assert exam_dates.today_in_japan(datetime(2026, 10, 12, 14, 59, tzinfo=UTC)) == date(
        2026, 10, 12
    )
    assert exam_dates.today_in_japan(datetime(2026, 10, 12, 15, 0, tzinfo=UTC)) == date(
        2026, 10, 13
    )


def test_learner_exam_dates_api(database_api, monkeypatch):
    client, _ = database_api
    monkeypatch.setattr(exam_dates, "today_in_japan", lambda: date(2026, 10, 13))

    # 未ログイン時は 401
    assert client.get("/api/exam-dates").status_code == 401

    # 管理者で試験日をいくつか作成
    login_as(client, "admin")
    client.post(
        "/api/admin/exam-dates",
        json={"name": "過去試験", "exam_date": "2026-10-10", "grade": "1"},
        headers=HEADERS,
    )
    client.post(
        "/api/admin/exam-dates",
        json={"name": "本日試験", "exam_date": "2026-10-13", "grade": "2"},
        headers=HEADERS,
    )
    client.post(
        "/api/admin/exam-dates",
        json={"name": "未来共通試験", "exam_date": "2026-11-20", "grade": None},
        headers=HEADERS,
    )
    client.post(
        "/api/admin/exam-dates",
        json={"name": "未来1級試験", "exam_date": "2026-11-15", "grade": "1"},
        headers=HEADERS,
    )

    # 学習者としてログイン
    login_as(client, "learner")

    # デフォルト: 今日以降の試験日のみ（過去日は除外）、試験日昇順
    res = client.get("/api/exam-dates")
    assert res.status_code == 200
    assert res.json()["total"] == 3
    items = res.json()["items"]
    assert len(items) == 3
    # 2026-10-13, 2026-11-15, 2026-11-20 の順
    assert [x["exam_date"] for x in items] == ["2026-10-13", "2026-11-15", "2026-11-20"]
    # 返却キーの検証
    assert set(items[0].keys()) == {"exam_date_id", "name", "exam_date", "grade", "version"}

    # include_past=True: 過去日も含む全件
    res_all = client.get("/api/exam-dates?include_past=true")
    assert res_all.status_code == 200
    assert res_all.json()["total"] == 4
    assert res_all.json()["items"][0]["name"] == "過去試験"

    # grade="1" での絞り込み: 1級または共通のみ
    res_g1 = client.get("/api/exam-dates?grade=1")
    assert res_g1.status_code == 200
    names_g1 = [x["name"] for x in res_g1.json()["items"]]
    assert names_g1 == ["未来1級試験", "未来共通試験"]
