import type { User } from '../../../domain/entities/user.js';

export type PublicUser = Omit<User, 'passwordHash'>;

export function toPublicUser({ id, name, email, createdAt }: User): PublicUser {
  return { id, name, email, createdAt };
}
