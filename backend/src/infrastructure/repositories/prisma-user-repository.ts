import type { User } from '../../domain/entities/user.js';
import type { UserRepository } from '../../domain/repositories/user-repository.js';
import { ConflictError } from '../../shared/errors/app-error.js';
import { Prisma } from '../database/generated/client.js';
import type { PrismaExecutor } from '../database/prisma-client.js';

const UNIQUE_VIOLATION = 'P2002';

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaExecutor) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async create(user: User): Promise<void> {
    try {
      await this.prisma.user.create({ data: user });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION) {
        throw new ConflictError('Ya existe una cuenta con ese correo');
      }
      throw error;
    }
  }
}
