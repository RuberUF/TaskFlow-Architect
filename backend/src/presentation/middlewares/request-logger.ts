import type { RequestHandler } from 'express';
import type { Logger } from '../../infrastructure/logging/logger.js';

export function requestLogger(logger: Logger): RequestHandler {
  return (request, response, next) => {
    const startedAt = performance.now();
    const path = request.path;
    response.on('finish', () => {
      logger.info(
        {
          method: request.method,
          path,
          status: response.statusCode,
          durationMs: Math.round(performance.now() - startedAt),
        },
        'petición atendida',
      );
    });
    next();
  };
}
