from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from app.reports import completion_percentage


@pytest.mark.parametrize(("completed", "total", "expected"), [(0, 0, 0.0), (1, 3, 33.33), (2, 2, 100.0)])
def test_completion_percentage(completed, total, expected):
    assert completion_percentage(completed, total) == expected


def test_report_calculates_metrics_for_one_user(client, add_user, add_task, add_event):
    user_id, other_user_id = add_user(), add_user()
    add_task(user_id)
    add_task(user_id, "IN_PROGRESS", age="1 day")
    add_task(user_id, "COMPLETED", age="1 day", resolution="1 hour")
    add_task(user_id, "COMPLETED", age="10 days", resolution="3 hours")
    add_task(other_user_id, "COMPLETED", age="1 day", resolution="9 hours")
    add_event(user_id)
    add_event(other_user_id)

    report = client.get("/reports", params={"userId": str(user_id), "days": 3}).json()

    assert report["summary"] == {
        "totalTasks": 4,
        "pendingTasks": 1,
        "inProgressTasks": 1,
        "completedTasks": 2,
        "completionPercentage": 50.0,
        "averageResolutionSeconds": 7200.0,
    }
    today = datetime.now(UTC).date()
    assert report["createdByDay"] == [
        {"date": str(today - timedelta(days=2)), "count": 0},
        {"date": str(today - timedelta(days=1)), "count": 2},
        {"date": str(today), "count": 1},
    ]
    assert report["events"] == {"pending": 1, "processed": 0, "failed": 0}


def test_report_without_tasks(client, add_user):
    report = client.get("/reports", params={"userId": str(add_user())}).json()
    assert report["summary"]["totalTasks"] == 0
    assert report["summary"]["averageResolutionSeconds"] is None
    assert len(report["createdByDay"]) == 30


@pytest.mark.parametrize("params", [{}, {"userId": "x"}, {"userId": str(uuid4()), "days": 91}])
def test_report_rejects_invalid_parameters(client, params):
    assert client.get("/reports", params=params).status_code == 422
