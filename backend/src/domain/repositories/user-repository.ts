import type { User } from '../entities/user.js';

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  /** Lanza ConflictError si el correo ya existe. */
  create(user: User): Promise<void>;
}
