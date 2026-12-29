import logging
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.main import create_app
from app.schemas import EventType
from tests.conftest import TOKEN


def notifications(caplog) -> list[dict]:
    return [record.fields for record in caplog.records if record.name == "notifications"]


@pytest.fixture(autouse=True)
def capture_logs(caplog):
    caplog.set_level(logging.INFO)


@pytest.mark.parametrize(
    ("event_type", "expected"),
    [
        ("TASK_CREATED", {"template": "task_created", "priority": "HIGH"}),
        ("TASK_COMPLETED", {"template": "task_completed", "resolutionSeconds": 90.0}),
    ],
)
def test_receives_and_processes_event(
    client, add_user, add_event, stored_event, caplog, event_type, expected
):
    event = add_event(add_user(), event_type)

    response = client.post("/events", json=event)

    assert response.status_code == 200
    assert response.json() == {"eventId": event["id"], "outcome": "processed"}
    stored = stored_event(event["id"])
    assert (stored.status, stored.attempts) == ("PROCESSED", 1)
    assert stored.processed_at is not None
    [notification] = notifications(caplog)
    assert expected.items() <= notification.items()


def test_repeated_event_is_notified_once(client, add_user, add_event, caplog):
    event = add_event(add_user())
    outcomes = [client.post("/events", json=event).json()["outcome"] for _ in range(2)]
    client.post("/process")
    assert outcomes == ["processed", "already_processed"]
    assert len(notifications(caplog)) == 1


def test_concurrent_deliveries_are_notified_once(client, add_user, add_event, caplog):
    event = add_event(add_user())
    with ThreadPoolExecutor(8) as pool:
        requests = [pool.submit(client.post, "/events", json=event) for _ in range(4)]
        requests += [pool.submit(client.post, "/process") for _ in range(4)]
        assert all(request.result().status_code == 200 for request in requests)
    assert len(notifications(caplog)) == 1


def test_event_missing_from_outbox_is_rejected(client, add_user, add_event):
    event = add_event(add_user()) | {"id": str(uuid4())}
    assert client.post("/events", json=event).status_code == 404


@pytest.mark.parametrize(
    "change", [{"id": "no-uuid"}, {"type": "TASK_DELETED"}, {"payload": None}, {"unexpected": 1}]
)
def test_invalid_event_is_rejected(client, add_user, add_event, change):
    assert client.post("/events", json=add_event(add_user()) | change).status_code == 422


def test_process_recovers_pending_backlog(client, add_user, add_event, caplog):
    user_id = add_user()
    for _ in range(3):
        add_event(user_id)
    assert client.post("/process").json() == {"processed": 3, "retryScheduled": 0, "failed": 0}
    assert client.post("/process").json() == {"processed": 0, "retryScheduled": 0, "failed": 0}
    assert len(notifications(caplog)) == 3


def test_failing_event_is_delayed_without_blocking_others(client, add_user, add_event, stored_event):
    user_id = add_user()
    broken = add_event(user_id, payload={"priority": "HIGH"})
    healthy = add_event(user_id)

    assert client.post("/process").json() == {"processed": 1, "retryScheduled": 1, "failed": 0}

    stored = stored_event(broken["id"])
    assert (stored.status, stored.attempts, stored.is_delayed) == ("PENDING", 1, True)
    assert "ValidationError" in stored.last_error
    assert stored_event(healthy["id"]).status == "PROCESSED"


def test_event_fails_permanently_after_max_attempts(client, engine, add_user, add_event, stored_event):
    event = add_event(add_user(), payload={"priority": "HIGH"})
    for _ in range(4):
        with engine.begin() as connection:
            connection.execute(text("UPDATE outbox_events SET available_at = now()"))
        client.post("/process")

    stored = stored_event(event["id"])
    assert (stored.status, stored.attempts) == ("FAILED", 3)
    assert client.post("/events", json=event).json()["outcome"] == "failed"


def test_event_is_processed_when_handler_recovers(settings, engine, add_user, add_event, stored_event):
    calls = []

    def flaky_handler(event):
        calls.append(event.id)
        if len(calls) == 1:
            raise ConnectionError("proveedor no disponible")

    event = add_event(add_user())
    app = create_app(settings, {EventType.TASK_CREATED: flaky_handler})
    with TestClient(app, headers={"Authorization": f"Bearer {TOKEN}"}) as client:
        assert client.post("/events", json=event).json()["outcome"] == "retry_scheduled"
        assert client.post("/process").json()["processed"] == 0
        with engine.begin() as connection:
            connection.execute(text("UPDATE outbox_events SET available_at = now()"))
        assert client.post("/process").json()["processed"] == 1

    stored = stored_event(event["id"])
    assert (stored.status, stored.attempts, stored.last_error) == ("PROCESSED", 2, None)
