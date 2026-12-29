import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from '../../infrastructure/logging/logger.js';
import { AppError, type ErrorCode, type ErrorDetail, NotFoundError } from '../../shared/errors/app-error.js';

const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  CONFLICT: 409,
  REPORT_UNAVAILABLE: 503,
};

/** Errores que lanza express.json(), identificados por su propiedad type. */
const BODY_ERRORS: Record<string, { status: number; code: string; message: string }> = {
  'entity.parse.failed': { status: 400, code: 'INVALID_JSON', message: 'El cuerpo no es un JSON válido' },
  'entity.too.large': { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'El cuerpo es demasiado grande' },
};

export function errorBody(code: string, message: string, details?: ErrorDetail[]) {
  return { error: { code, message, ...(details && { details }) } };
}

export const routeNotFound: RequestHandler = () => {
  throw new NotFoundError('La ruta no existe');
};

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error, request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    if (error instanceof AppError) {
      response.status(HTTP_STATUS[error.code]).json(errorBody(error.code, error.message, error.details));
      return;
    }
    const bodyError = BODY_ERRORS[error?.type];
    if (bodyError) {
      response.status(bodyError.status).json(errorBody(bodyError.code, bodyError.message));
      return;
    }
    if (error instanceof URIError) {
      response.status(400).json(errorBody('VALIDATION_ERROR', 'La URL no es válida'));
      return;
    }
    if (isClientError(error?.status)) {
      response.status(error.status).json(errorBody('BAD_REQUEST', 'No se pudo interpretar la petición'));
      return;
    }
    logger.error({ err: error, method: request.method, path: request.path }, 'error no controlado');
    response.status(500).json(errorBody('INTERNAL_ERROR', 'Ocurrió un error inesperado'));
  };
}

function isClientError(status: unknown): boolean {
  return typeof status === 'number' && status >= 400 && status < 500;
}
