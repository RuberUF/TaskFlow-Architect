import type { OutboxWriter } from '../../domain/repositories/outbox-repository.js';
import type { TaskRepository } from '../../domain/repositories/task-repository.js';

export interface TransactionalRepositories {
  tasks: TaskRepository;
  outbox: OutboxWriter;
}

/** Todo lo escrito dentro de work se confirma o se revierte en conjunto. */
export interface UnitOfWork {
  run<T>(work: (repositories: TransactionalRepositories) => Promise<T>): Promise<T>;
}
