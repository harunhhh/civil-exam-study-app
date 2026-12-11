"""学習を集計するお知らせは配信時の対象者だけに見せ、あとから学習中になった人は管理者が足す。"""

from conftest import login_as
from sqlalchemy.orm import Session
from test_announcement_learning_progress import H, progress, seed_notice

from app.models import User


def can_open(client, notice):
    """1 件を開けるか。開けないときは「お知らせが見つかりません。」になる。"""
    detail = client.get(f"/api/announcements/{notice}/practice").json().get("detail")
    return detail != "お知らせが見つかりません。"


def visible_ids(client):
    response = client.get("/api/announcements")
    assert response.status_code == 200, response.text
    return {item["announcement_id"] for item in response.json()["items"]}


def test_later_studying_learner_sees_tracked_notice_only_after_admin_adds_them(database_api):
    client, engine = database_api
    notice = seed_notice(client, engine)  # 配信時、架空3は学習中ではない
    before = progress(client, notice)
    with Session(engine) as db:
        db.get(User, 3).is_studying = True
        db.commit()

    # 配信時の対象者ではないので、学習中になっても見えない（集計とそろえる）
    login_as(client, "fixture3")
    assert notice not in visible_ids(client)
    assert not can_open(client, notice)

    # 管理者は、まだ対象者に入っていない今の学習中の人数を見て、送り直せる
    login_as(client)
    assert progress(client, notice)["missing_count"] == 1
    path = f"/api/admin/announcements/{notice}/recipients"
    assert client.post(path, headers={"Origin": "https://untrusted.example.com"}).status_code == 403
    added = client.post(path, headers=H)
    assert added.status_code == 200, added.text
    assert added.json() == {"added_count": 1}
    after = progress(client, notice)
    assert after["target_count"] == before["target_count"] + 1
    assert after["missing_count"] == 0
    assert client.post(path, headers=H).json() == {"added_count": 0}

    login_as(client, "fixture3")
    assert notice in visible_ids(client)
    assert can_open(client, notice)


def test_untracked_notice_keeps_current_studying_rule_and_cannot_add_recipients(database_api):
    client, engine = database_api
    seed_notice(client, engine)
    plain = client.post(
        "/api/admin/announcements",
        json={"title": "連絡だけ", "content": "問題のリンクなし", "target_audience": "learners"},
        headers=H,
    )
    assert plain.status_code == 201, plain.text
    plain_id = plain.json()["announcement_id"]
    assert (
        client.post(f"/api/admin/announcements/{plain_id}/recipients", headers=H).status_code == 409
    )
    with Session(engine) as db:
        db.get(User, 3).is_studying = True
        db.commit()
    # 集計しないお知らせは、今までどおり見る時点の学習状況で決まる
    login_as(client, "fixture3")
    assert plain_id in visible_ids(client)
