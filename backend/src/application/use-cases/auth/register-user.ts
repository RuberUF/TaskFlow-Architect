import { randomUUID } from 'node:crypto';
import type { User } from '../../../domain/entities/user.js';
import type { UserRepository } from '../../../domain/repositories/user-repository.js';
import { Email } from '../../../domain/value-objects/email.js';
import type { PasswordHasher, TokenIssuer } from '../../interfaces/security.js';
import { type PublicUser, toPublicUser } from './public-user.js';

export interface AuthResult {
  token: string;
  user: PublicUser;
}

export class RegisterUser {
  constructor(
    private readonly users: UserRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenIssuer: TokenIssuer,
  ) {}

  async execute(input: { name: string; email: string; password: string }): Promise<AuthResult> {
    const user: User = {
      id: randomUUID(),
      name: input.name,
      email: Email.create(input.email).value,
      passwordHash: await this.passwordHasher.hash(input.password),
      createdAt: new Date(),
    };
    await this.users.create(user);
    return { token: this.tokenIssuer.issue(user.id), user: toPublicUser(user) };
  }
}
