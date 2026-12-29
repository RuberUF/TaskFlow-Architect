import type { RequestHandler, Response } from 'express';
import type { TokenVerifier } from '../../application/interfaces/security.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';

export function authenticate(tokenVerifier: TokenVerifier): RequestHandler {
  return (request, response, next) => {
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedError('Debes iniciar sesión');
    }
    response.locals.userId = tokenVerifier.verify(token);
    next();
  };
}

export function authenticatedUserId(response: Response): string {
  const userId: unknown = response.locals.userId;
  if (typeof userId !== 'string') throw new UnauthorizedError('Debes iniciar sesión');
  return userId;
}
