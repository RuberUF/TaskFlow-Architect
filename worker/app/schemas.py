from datetime import date, datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class EventType(StrEnum):
    TASK_CREATED = "TASK_CREATED"
    TASK_COMPLETED = "TASK_COMPLETED"


class EventOutcome(StrEnum):
    PROCESSED = "processed"
    ALREADY_PROCESSED = "already_processed"
    RETRY_SCHEDULED = "retry_scheduled"
    FAILED = "failed"


class IncomingEvent(ApiModel):
    id: UUID
    type: EventType
    task_id: UUID
    user_id: UUID
    payload: dict[str, Any]
    created_at: datetime


class EventResult(ApiModel):
    event_id: UUID
    outcome: EventOutcome


class ProcessResult(ApiModel):
    processed: int = 0
    retry_scheduled: int = 0
    failed: int = 0


class ReportSummary(ApiModel):
    total_tasks: int
    pending_tasks: int
    in_progress_tasks: int
    completed_tasks: int
    completion_percentage: float
    average_resolution_seconds: float | None


class DailyCount(ApiModel):
    date: date
    count: int


class EventCounts(ApiModel):
    pending: int
    processed: int
    failed: int


class TaskReport(ApiModel):
    generated_at: datetime
    period_days: int = Field(ge=1)
    summary: ReportSummary
    created_by_day: list[DailyCount]
    events: EventCounts
