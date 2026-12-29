import logging
import secrets
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings
from app.database import create_database_engine, is_database_ready
from app.notifications import EVENT_HANDLERS, EventHandler
from app.processor import EventNotFoundError, EventProcessor
from app.reports import generate_report
from app.schemas import EventResult, EventType, IncomingEvent, ProcessResult, TaskReport

logger = logging.getLogger("http")


def create_app(settings: Settings, handlers: Mapping[EventType, EventHandler] = EVENT_HANDLERS) -> FastAPI:
    engine = create_database_engine(settings.database_url)
    processor = EventProcessor(engine, handlers, settings.max_attempts, settings.retry_base_seconds)
    expected_token = settings.worker_token.get_secret_value().encode()
    bearer = HTTPBearer(auto_error=False)

    def require_service_token(
        credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    ) -> None:
        if credentials is None or not secrets.compare_digest(
            credentials.credentials.encode(), expected_token
        ):
            raise HTTPException(401, "Token de servicio no válido", headers={"WWW-Authenticate": "Bearer"})

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        yield
        engine.dispose()

    app = FastAPI(title="TaskFlow Worker", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    internal = APIRouter(dependencies=[Depends(require_service_token)])

    @app.exception_handler(SQLAlchemyError)
    def database_error(request: Request, error: SQLAlchemyError) -> JSONResponse:
        fields = {"path": request.url.path, "reason": type(error).__name__}
        logger.error("error de base de datos", extra={"fields": fields})
        return JSONResponse({"detail": "La base de datos no está disponible"}, 503)

    @app.get("/health")
    def health() -> JSONResponse:
        ready = is_database_ready(engine)
        body = {
            "status": "ok" if ready else "unavailable",
            "service": "worker",
            "database": "up" if ready else "down",
        }
        return JSONResponse(body, 200 if ready else 503)

    @internal.post("/events")
    def receive_event(event: IncomingEvent) -> EventResult:
        """El cuerpo solo identifica el evento: los datos que se procesan son los guardados en el outbox."""
        try:
            return EventResult(event_id=event.id, outcome=processor.process_event(event.id))
        except EventNotFoundError as error:
            raise HTTPException(404, "El evento no existe en el outbox") from error

    @internal.post("/process")
    def process_pending() -> ProcessResult:
        result = processor.process_due(settings.batch_size)
        logger.info("lote procesado", extra={"fields": result.model_dump(by_alias=True)})
        return result

    @internal.get("/reports")
    def get_report(
        user_id: Annotated[UUID, Query(alias="userId")],
        days: Annotated[int, Query(ge=1, le=90)] = 30,
    ) -> TaskReport:
        return generate_report(engine, user_id, days)

    app.include_router(internal)
    return app
