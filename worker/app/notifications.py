import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from app.schemas import EventType

logger = logging.getLogger("notifications")


@dataclass(frozen=True)
class StoredEvent:
    id: UUID
    type: EventType
    task_id: UUID
    user_id: UUID
    payload: dict[str, Any]
    attempts: int


class EventPayload(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel)


class TaskCreatedPayload(EventPayload):
    priority: Literal["LOW", "MEDIUM", "HIGH"]
    created_at: datetime


class TaskCompletedPayload(EventPayload):
    created_at: datetime
    completed_at: datetime


def notify_task_created(event: StoredEvent) -> None:
    payload = TaskCreatedPayload.model_validate(event.payload)
    _send(event, "task_created", {"priority": payload.priority})


def notify_task_completed(event: StoredEvent) -> None:
    payload = TaskCompletedPayload.model_validate(event.payload)
    seconds = (payload.completed_at - payload.created_at).total_seconds()
    _send(event, "task_completed", {"resolutionSeconds": round(seconds, 3)})


def _send(event: StoredEvent, template: str, data: dict[str, Any]) -> None:
    fields = {
        "eventId": event.id,
        "taskId": event.task_id,
        "userId": event.user_id,
        "template": template,
        **data,
    }
    logger.info("notificación simulada", extra={"fields": fields})


EventHandler = Callable[[StoredEvent], None]

EVENT_HANDLERS: Mapping[EventType, EventHandler] = {
    EventType.TASK_CREATED: notify_task_created,
    EventType.TASK_COMPLETED: notify_task_completed,
}
