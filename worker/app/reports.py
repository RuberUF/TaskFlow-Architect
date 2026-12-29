from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import Engine, text

from app.schemas import DailyCount, EventCounts, ReportSummary, TaskReport

SUMMARY = text("""
    SELECT
        count(*) AS total,
        count(*) FILTER (WHERE status = 'PENDING') AS pending,
        count(*) FILTER (WHERE status = 'IN_PROGRESS') AS in_progress,
        count(*) FILTER (WHERE status = 'COMPLETED') AS completed,
        avg(extract(epoch FROM completed_at - created_at)) AS average_seconds
    FROM tasks
    WHERE user_id = :user_id
""")

CREATED_BY_DAY = text("""
    SELECT day::date AS date, count(tasks.id) AS count
    FROM generate_series(
        date_trunc('day', now() AT TIME ZONE 'UTC') - make_interval(days => :days - 1),
        date_trunc('day', now() AT TIME ZONE 'UTC'),
        interval '1 day'
    ) AS day
    LEFT JOIN tasks
        ON tasks.user_id = :user_id
        AND tasks.created_at >= day AT TIME ZONE 'UTC'
        AND tasks.created_at < (day + interval '1 day') AT TIME ZONE 'UTC'
    GROUP BY day
    ORDER BY day
""")

EVENT_COUNTS = text("""
    SELECT
        count(*) FILTER (WHERE status = 'PENDING') AS pending,
        count(*) FILTER (WHERE status = 'PROCESSED') AS processed,
        count(*) FILTER (WHERE status = 'FAILED') AS failed
    FROM outbox_events
    WHERE user_id = :user_id
""")


def completion_percentage(completed: int, total: int) -> float:
    return round(100 * completed / total, 2) if total else 0.0


def generate_report(engine: Engine, user_id: UUID, days: int) -> TaskReport:
    parameters = {"user_id": user_id, "days": days}
    # REPEATABLE READ: las tres consultas ven la misma instantánea de los datos.
    with engine.connect().execution_options(isolation_level="REPEATABLE READ") as connection:
        summary = connection.execute(SUMMARY, parameters).one()
        created_by_day = connection.execute(CREATED_BY_DAY, parameters).all()
        events = connection.execute(EVENT_COUNTS, parameters).one()

    average = summary.average_seconds
    return TaskReport(
        generated_at=datetime.now(UTC),
        period_days=days,
        summary=ReportSummary(
            total_tasks=summary.total,
            pending_tasks=summary.pending,
            in_progress_tasks=summary.in_progress,
            completed_tasks=summary.completed,
            completion_percentage=completion_percentage(summary.completed, summary.total),
            average_resolution_seconds=None if average is None else round(float(average), 3),
        ),
        created_by_day=[DailyCount(date=row.date, count=row.count) for row in created_by_day],
        events=EventCounts(pending=events.pending, processed=events.processed, failed=events.failed),
    )
