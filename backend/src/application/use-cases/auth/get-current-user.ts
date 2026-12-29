import type { UserRepository } from '../../../domain/repositories/user-repository.js';
import { UnauthorizedError } from '../../../shared/errors/app-error.js';
import { type PublicUser, toPublicUser } from './public-user.js';

export class GetCurrentUser {
  constructor(private readonly users: UserRepository) {}

  async execute(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedError('La sesión ya no es válida');
    return toPublicUser(user);
  }
}
