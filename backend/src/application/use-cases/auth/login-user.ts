import type { UserRepository } from '../../../domain/repositories/user-repository.js';
import { Email } from '../../../domain/value-objects/email.js';
import { UnauthorizedError } from '../../../shared/errors/app-error.js';
import type { PasswordHasher, TokenIssuer } from '../../interfaces/security.js';
import { toPublicUser } from './public-user.js';
import type { AuthResult } from './register-user.js';

export class LoginUser {
  private decoyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenIssuer: TokenIssuer,
  ) {}

  async execute(input: { email: string; password: string }): Promise<AuthResult> {
    const user = await this.users.findByEmail(Email.create(input.email).value);
    // Comparar siempre contra un hash evita revelar por tiempo de respuesta si el correo existe.
    const hash = user?.passwordHash ?? (await this.getDecoyHash());
    const passwordMatches = await this.passwordHasher.verify(input.password, hash);
    if (!user || !passwordMatches) {
      throw new UnauthorizedError('Correo o contraseña incorrectos');
    }
    return { token: this.tokenIssuer.issue(user.id), user: toPublicUser(user) };
  }

  private getDecoyHash(): Promise<string> {
    this.decoyHash ??= this.passwordHasher.hash('decoy-password');
    return this.decoyHash;
  }
}
