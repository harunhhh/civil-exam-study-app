"""学習中フラグの動的連動と未読件数表示の検証。"""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core import passwords
from app.models import Announcement, User

H = {"Origin": "http://testserver"}


def test_announcements_studying_toggle_and_unread_count(database_api):
    client, engine = database_api

    # 1. ユーザ作成（管理者と学習者）
    with Session(engine) as db_session:
        admin = User(
            login_id="admin_notice@example.com",
            name="管理者",
            role="admin",
            password_hash=passwords.hash_password("Pass123!"),
            is_studying=True,
        )
        learner = User(
            login_id="learner_notice@example.com",
            name="学習者",
            role="learner",
            password_hash=passwords.hash_password("Pass123!"),
            is_studying=True,
        )
        db_session.add_all([admin, learner])
        db_session.commit()
        db_session.refresh(learner)
        learner_id = learner.user_id

        # 2. お知らせを2件作成（1件はall向け、1件はlearners向け）
        notice_all = Announcement(
            title="全員向けお知らせ",
            content="全体連絡です",
            target_audience="all",
            created_at=datetime.now(UTC),
        )
        notice_learners = Announcement(
            title="学習者限定お知らせ",
            content="学習中の方への連絡です",
            target_audience="learners",
            created_at=datetime.now(UTC),
        )
        db_session.add_all([notice_all, notice_learners])
        db_session.commit()
        db_session.refresh(notice_all)
        db_session.refresh(notice_learners)
        all_id = notice_all.announcement_id
        learners_id = notice_learners.announcement_id

    # 3. 学習者としてログイン
    login_res = client.post(
        "/api/auth/login",
        json={"email": "learner_notice@example.com", "password": "Pass123!"},
        headers=H,
    )
    assert login_res.status_code == 200
    settings_res = client.get("/api/me/exam-settings")
    assert settings_res.status_code == 200
    assert settings_res.json()["is_studying"] is True

    # 4. 学習中=Trueのとき、2件とも取得でき、未読件数は2件
    res = client.get("/api/announcements")
    assert res.status_code == 200
    data = res.json()
    item_ids = [item["announcement_id"] for item in data["items"]]
    assert all_id in item_ids
    assert learners_id in item_ids
    assert data["unread_count"] == 2

    # 5. 1件にチェックマークを入れる（確認済みにする）
    check_res = client.put(
        f"/api/announcements/{all_id}/check",
        json={"checked": True},
        headers=H,
    )
    assert check_res.status_code == 200

    # 未読件数が 1件 に減少することを確認
    res2 = client.get("/api/announcements")
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["unread_count"] == 1

    # 6. ユーザが「学習中」を外す（is_studying = False に変更）
    with Session(engine) as db_session:
        u = db_session.get(User, learner_id)
        u.is_studying = False
        db_session.commit()

    # 7. 学習中を外した後は、target_audience="learners" のお知らせが表示されなくなり、
    # target_audience="all" のみ表示される
    res3 = client.get("/api/announcements")
    assert res3.status_code == 200
    data3 = res3.json()
    item_ids3 = [item["announcement_id"] for item in data3["items"]]
    assert all_id in item_ids3
    assert learners_id not in item_ids3
    # notice_all は既にチェック済みなので、未読件数は 0件 になる
    assert data3["unread_count"] == 0

    # learners向けお知らせに直接アクセスしても 404 になること
    res_direct = client.get(f"/api/announcements/{learners_id}")
    assert res_direct.status_code == 404
