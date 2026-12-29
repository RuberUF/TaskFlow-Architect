import logging
from collections.abc import Mapping
from uuid import UUID

from sqlalchemy import Connection, Engine, Row, text

from app.notifications import EventHandler, StoredEvent
from app.schemas import EventOutcome, EventType, ProcessResult

logger = logging.getLogger("processor")

MAX_RETRY_SECONDS = 3600
MAX_ERROR_LENGTH = 500

SELECT_BY_ID = text("""
    SELECT id, type, task_id, user_id, payload, status, attempts
    FROM outbox_events
    WHERE id = :id
    FOR UPDATE
""")

SELECT_NEXT_DUE = text("""
    SELECT id, type, task_id, user_id, payload, status, attempts
    FROM outbox_events
    WHERE status = 'PENDING' AND available_at <= now()
    ORDER BY available_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
""")

MARK_PROCESSED = text("""
    UPDATE outbox_events
    SET status = 'PROCESSED', processed_at = now(), attempts = attempts + 1, last_error = NULL
    WHERE id = :id
""")

SCHEDULE_RETRY = text("""
    UPDATE outbox_events
    SET attempts = attempts + 1, last_error = :error, available_at = now() + make_interval(secs => :delay)
    WHERE id = :id
""")

MARK_FAILED = text("""
    UPDATE outbox_events
    SET status = 'FAILED', attempts = attempts + 1, last_error = :error
    WHERE id = :id
""")


class EventNotFoundError(Exception):
    pass


class EventProcessor:
    """Procesa cada evento en su propia transacción, con la fila bloqueada hasta registrar el resultado."""

    def __init__(
        self,
        engine: Engine,
        handlers: Mapping[EventType, EventHandler],
        max_attempts: int,
        retry_base_seconds: int,
    ) -> None:
        self._engine = engine
        self._handlers = handlers
        self._max_attempts = max_attempts
        self._retry_base_seconds = retry_base_seconds

    def process_event(self, event_id: UUID) -> EventOutcome:
        with self._engine.begin() as connection:
            row = connection.execute(SELECT_BY_ID, {"id": event_id}).one_or_none()
            if row is None:
                raise EventNotFoundError
            if row.status == "PROCESSED":
                return EventOutcome.ALREADY_PROCESSED
            if row.status == "FAILED":
                return EventOutcome.FAILED
            return self._handle(connection, row)

    def process_due(self, limit: int) -> ProcessResult:
        result = ProcessResult()
        for _ in range(limit):
            outcome = self._process_next_due()
            if outcome is None:
                break
            setattr(result, outcome.value, getattr(result, outcome.value) + 1)
        return result

    def _process_next_due(self) -> EventOutcome | None:
        with self._engine.begin() as connection:
            row = connection.execute(SELECT_NEXT_DUE).one_or_none()
            return None if row is None else self._handle(connection, row)

    def _handle(self, connection: Connection, row: Row) -> EventOutcome:
        event = StoredEvent(row.id, EventType(row.type), row.task_id, row.user_id, row.payload, row.attempts)
        try:
            self._handlers[event.type](event)
        except Exception as error:
            return self._register_failure(connection, event, error)
        connection.execute(MARK_PROCESSED, {"id": event.id})
        return EventOutcome.PROCESSED

    def _register_failure(self, connection: Connection, event: StoredEvent, error: Exception) -> EventOutcome:
        attempt = event.attempts + 1
        reason = f"{type(error).__name__}: {error}"[:MAX_ERROR_LENGTH]
        is_final = attempt >= self._max_attempts
        logger.warning(
            "evento no procesado",
            extra={"fields": {"eventId": event.id, "attempt": attempt, "final": is_final, "reason": reason}},
        )
        if is_final:
            connection.execute(MARK_FAILED, {"id": event.id, "error": reason})
            return EventOutcome.FAILED
        delay = min(self._retry_base_seconds * 2**event.attempts, MAX_RETRY_SECONDS)
        connection.execute(SCHEDULE_RETRY, {"id": event.id, "error": reason, "delay": delay})
        return EventOutcome.RETRY_SCHEDULED
