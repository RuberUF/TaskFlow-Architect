import jwt from 'jsonwebtoken';
import type { TokenIssuer, TokenVerifier } from '../../application/interfaces/security.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';

const ALGORITHM = 'HS256';
const ISSUER = 'taskflow-api';

export class JwtTokenService implements TokenIssuer, TokenVerifier {
  constructor(
    private readonly secret: string,
    private readonly expiresIn: string,
  ) {}

  issue(userId: string): string {
    return jwt.sign({}, this.secret, {
      subject: userId,
      issuer: ISSUER,
      algorithm: ALGORITHM,
      expiresIn: this.expiresIn as jwt.SignOptions['expiresIn'],
    });
  }

  verify(token: string): string {
    try {
      const claims = jwt.verify(token, this.secret, { algorithms: [ALGORITHM], issuer: ISSUER });
      if (typeof claims !== 'string' && claims.sub) return claims.sub;
    } catch (error) {
      if (!(error instanceof jwt.JsonWebTokenError)) throw error;
    }
    throw new UnauthorizedError('La sesión no es válida o ha expirado');
  }
}
