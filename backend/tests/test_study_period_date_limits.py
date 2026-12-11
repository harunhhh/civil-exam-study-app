"""学習期間の日付境界を架空DBで検証する。"""

from datetime import UTC, datetime

import pytest
from conftest import login_as
from sqlalchemy.orm import Session

from app.models import StudyPeriod

H = {"Origin": "http://testserver"}
INVALID = [("2026-11-01", "9999-12-31"), ("0001-01-01", "2026-11-01")]
VALID = [("2026-11-01", "2026-11-03"), ("0001-01-02", "9999-12-30")]


@pytest.fixture
def period_api(database_api):
    client, engine = database_api
    with Session(engine) as db:
        db.add(
            StudyPeriod(
                period_id=1,
                user_id=2,
                started_at=datetime(2026, 11, 1, tzinfo=UTC),
                ended_at=datetime(2026, 11, 2, tzinfo=UTC),
                version=1,
            )
        )
        db.commit()
    login_as(client)
    return client, engine


@pytest.mark.parametrize("start,end", INVALID)
def test_grade_date_overflow_returns_validation_error(period_api, start, end):
    client, _ = period_api
    response = client.get(
        "/api/admin/grades/study-periods", params={"start_day": start, "end_day": end}
    )
    assert response.status_code == 422, response.text
    assert "日" in response.json()["detail"]


@pytest.mark.parametrize("start,end", INVALID)
def test_correction_date_overflow_preserves_existing_period(period_api, start, end):
    client, engine = period_api
    response = client.patch(
        "/api/admin/study-periods/1",
        headers=H,
        json={"start_day": start, "end_day": end, "version": 1},
    )
    assert response.status_code == 422, response.text
    with Session(engine) as db:
        row = db.get(StudyPeriod, 1)
        assert row.version == 1
        assert row.started_at.date().isoformat() == "2026-11-01"
        assert row.ended_at.date().isoformat() == "2026-11-02"


@pytest.mark.parametrize("start,end", VALID)
def test_supported_grade_dates_remain_usable(period_api, start, end):
    client, _ = period_api
    response = client.get(
        "/api/admin/grades/study-periods", params={"start_day": start, "end_day": end}
    )
    assert response.status_code == 200, response.text


@pytest.mark.parametrize("start,end", VALID)
def test_supported_correction_keeps_inclusive_end_date(period_api, start, end):
    client, _ = period_api
    response = client.patch(
        "/api/admin/study-periods/1",
        headers=H,
        json={"start_day": start, "end_day": end, "version": 1},
    )
    assert response.status_code == 200, response.text
    value = response.json()
    assert value["version"] == 2
    assert value["ended_at"].startswith(end + "T15:00:00")
