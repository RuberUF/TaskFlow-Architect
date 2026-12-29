import json
import os
from collections.abc import Callable, Iterator
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, make_url, text

from app.config import Settings
from app.main import create_app

MIGRATIONS = Path(__file__).parents[2] / "backend" / "prisma" / "migrations"
TOKEN = "token-de-servicio-solo-para-pruebas"


@pytest.fixture(scope="session")
def database_url() -> Iterator[str]:
    """Base de datos exclusiva para la ejecución, creada con las mismas migraciones que usa la API."""
    server_url = os.environ.get("TEST_DATABASE_URL")
    if not server_url:
        pytest.exit("Define TEST_DATABASE_URL o ejecuta scripts/test.sh", returncode=2)
    url = make_url(server_url).set(drivername="postgresql+psycopg")
    name = f"taskflow_worker_test_{uuid4().hex[:12]}"
    admin = create_engine(url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    test_url = url.set(database=name)
    engine = create_engine(test_url)
    with engine.begin() as connection:
        for migration in sorted(MIGRATIONS.glob("*/migration.sql")):
            connection.exec_driver_sql(migration.read_text())
    engine.dispose()

    yield test_url.render_as_string(hide_password=False)

    with admin.connect() as connection:
        connection.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
    admin.dispose()


@pytest.fixture
def engine(database_url: str) -> Iterator[Engine]:
    engine = create_engine(database_url)
    with engine.begin() as connection:
        connection.execute(text("TRUNCATE users CASCADE"))
    yield engine
    engine.dispose()


@pytest.fixture
def settings(database_url: str) -> Settings:
    return Settings(_env_file=None, database_url=database_url, worker_token=TOKEN, max_attempts=3)


@pytest.fixture
def client(settings: Settings, engine: Engine) -> Iterator[TestClient]:
    with TestClient(create_app(settings), headers={"Authorization": f"Bearer {TOKEN}"}) as client:
        yield client


@pytest.fixture
def add_user(engine: Engine) -> Callable[[], UUID]:
    def add() -> UUID:
        user_id = uuid4()
        with engine.begin() as connection:
            connection.execute(
                text("INSERT INTO users (id, name, email, password_hash) VALUES (:id, 'Ana', :email, 'x')"),
                {"id": user_id, "email": f"{user_id}@example.com"},
            )
        return user_id

    return add


@pytest.fixture
def add_task(engine: Engine) -> Callable[..., UUID]:
    def add(
        user_id: UUID, status: str = "PENDING", age: str = "0 days", resolution: str | None = None
    ) -> UUID:
        task_id = uuid4()
        with engine.begin() as connection:
            connection.execute(
                text("""
                    INSERT INTO tasks (id, title, status, user_id, created_at, completed_at)
                    VALUES (:id, 'Tarea', CAST(:status AS task_status), :user_id,
                            now() - CAST(:age AS interval),
                            now() - CAST(:age AS interval) + CAST(:resolution AS interval))
                """),
                {"id": task_id, "status": status, "user_id": user_id, "age": age, "resolution": resolution},
            )
        return task_id

    return add


@pytest.fixture
def add_event(engine: Engine) -> Callable[..., dict]:
    def add(user_id: UUID, type: str = "TASK_CREATED", payload: dict | None = None) -> dict:
        payload = payload or {
            "priority": "HIGH",
            "createdAt": "2026-01-01T10:00:00Z",
            "completedAt": "2026-01-01T10:01:30Z",
        }
        event = {"id": str(uuid4()), "type": type, "taskId": str(uuid4()), "userId": str(user_id)}
        with engine.begin() as connection:
            connection.execute(
                text("""
                    INSERT INTO outbox_events (id, type, task_id, user_id, payload)
                    VALUES (:id, CAST(:type AS outbox_event_type), :taskId, :userId, CAST(:payload AS jsonb))
                """),
                {**event, "payload": json.dumps(payload)},
            )
        return {**event, "payload": payload, "createdAt": "2026-01-01T10:00:00Z"}

    return add


@pytest.fixture
def stored_event(engine: Engine) -> Callable[[str], object]:
    def get(event_id: str) -> object:
        with engine.connect() as connection:
            query = text("SELECT *, available_at > now() AS is_delayed FROM outbox_events WHERE id = :id")
            return connection.execute(query, {"id": event_id}).one()

    return get
