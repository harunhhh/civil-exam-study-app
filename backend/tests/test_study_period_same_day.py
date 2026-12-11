"""同日内の期間を訂正しても、変更していない時刻を広げない。"""

from datetime import UTC, date, datetime

import pytest
from conftest import login_as
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ExamDate, StudyPeriod, StudyPeriodChange

H = {"Origin": "http://testserver"}


@pytest.mark.parametrize("period_id,end_day", [(1, "2026-11-01"), (2, None)])
def test_exam_only_correction_preserves_same_day_boundaries(database_api, period_id, end_day):
    client, engine = database_api
    start = datetime(2026, 11, 1, 1, tzinfo=UTC)
    end = datetime(2026, 11, 1, 2, tzinfo=UTC)
    resumed = datetime(2026, 11, 1, 3, tzinfo=UTC)
    with Session(engine) as db:
        db.add(ExamDate(exam_date_id=1, name="試験", exam_date=date(2099, 1, 1), grade="2"))
        db.add_all(
            [
                StudyPeriod(period_id=1, user_id=2, started_at=start, ended_at=end, version=1),
                StudyPeriod(period_id=2, user_id=2, started_at=resumed, version=1),
            ]
        )
        db.commit()
    login_as(client)
    path = f"/api/admin/study-periods/{period_id}"
    body = {"start_day": "2026-11-01", "end_day": end_day, "exam_date_id": 1, "version": 1}
    response = client.patch(path, json=body, headers=H)
    assert response.status_code == 200, response.text
    assert response.json()["exam_date_id"] == 1
    with Session(engine) as db:
        row = db.get(StudyPeriod, period_id)
        assert row.started_at.replace(tzinfo=UTC) == (start if period_id == 1 else resumed)
        assert (row.ended_at.replace(tzinfo=UTC) if row.ended_at else None) == (
            end if period_id == 1 else None
        )
        changes = list(
            db.scalars(select(StudyPeriodChange).where(StudyPeriodChange.period_id == period_id))
        )
        assert {change.field for change in changes} == {"exam"}
    # 古いバージョンと、本当に隣の期間へ広げる変更は引き続き拒否する。
    assert client.patch(path, json=body, headers=H).status_code == 409
    overlapping = {**body, "version": response.json()["version"]}
    overlapping["end_day" if period_id == 1 else "start_day"] = (
        "2026-11-02" if period_id == 1 else "2026-10-31"
    )
    assert client.patch(path, json=overlapping, headers=H).status_code == 409
