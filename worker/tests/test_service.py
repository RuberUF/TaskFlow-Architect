import json
import logging

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.logs import JsonFormatter
from app.main import create_app
from tests.conftest import TOKEN


@pytest.mark.parametrize(("method", "path"), [("POST", "/events"), ("POST", "/process"), ("GET", "/reports")])
@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer incorrecto"}])
def test_internal_endpoints_require_service_token(settings, method, path, headers):
    with TestClient(create_app(settings)) as client:
        assert client.request(method, path, headers=headers).status_code == 401


def test_health_is_public(settings):
    with TestClient(create_app(settings)) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "worker", "database": "up"}


def test_database_outage_returns_503_without_details():
    url = "postgresql://usuario:clave@127.0.0.1:9/nada"
    app = create_app(Settings(_env_file=None, database_url=url, worker_token=TOKEN))
    with TestClient(app, headers={"Authorization": f"Bearer {TOKEN}"}) as client:
        response = client.post("/process")
        assert client.get("/health").status_code == 503
    assert response.status_code == 503
    assert response.json() == {"detail": "La base de datos no está disponible"}


@pytest.mark.parametrize("scheme", ["postgres", "postgresql"])
def test_settings_select_psycopg_driver(scheme):
    settings = Settings(_env_file=None, database_url=f"{scheme}://host/db", worker_token=TOKEN)
    assert settings.database_url == "postgresql+psycopg://host/db"


def test_settings_reject_short_token_without_revealing_it():
    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None, database_url="postgresql://host/db", worker_token="corto")
    assert "corto" not in str(error.value)


def test_logs_are_json():
    record = logging.LogRecord("x", logging.INFO, "", 0, "hola", None, None)
    record.fields = {"eventId": "1"}
    entry = json.loads(JsonFormatter().format(record))
    assert entry | {"level": "info", "service": "worker", "msg": "hola", "eventId": "1"} == entry
