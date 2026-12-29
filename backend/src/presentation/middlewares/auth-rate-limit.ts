import { rateLimit } from 'express-rate-limit';
import { errorBody } from './error-handler.js';

const WINDOW_MS = 15 * 60 * 1000;

export function authRateLimit(limit: number) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: errorBody('TOO_MANY_REQUESTS', 'Demasiados intentos. Espera unos minutos'),
  });
}
