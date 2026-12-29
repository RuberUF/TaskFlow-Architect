import type { TransactionalRepositories, UnitOfWork } from '../../application/interfaces/unit-of-work.js';
import { PrismaOutboxRepository } from '../repositories/prisma-outbox-repository.js';
import { PrismaTaskRepository } from '../repositories/prisma-task-repository.js';
import type { PrismaClient } from './generated/client.js';

export class PrismaUnitOfWork implements UnitOfWork {
  constructor(private readonly prisma: PrismaClient) {}

  run<T>(work: (repositories: TransactionalRepositories) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((transaction) =>
      work({
        tasks: new PrismaTaskRepository(transaction),
        outbox: new PrismaOutboxRepository(transaction),
      }),
    );
  }
}
