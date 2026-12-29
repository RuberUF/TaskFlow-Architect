import type { EventNotifier } from '../../src/application/interfaces/event-delivery.js';
import type { PasswordHasher, TokenIssuer } from '../../src/application/interfaces/security.js';
import type { TransactionalRepositories, UnitOfWork } from '../../src/application/interfaces/unit-of-work.js';
import type { OutboxEvent } from '../../src/domain/entities/outbox-event.js';
import { Task, type TaskStatus } from '../../src/domain/entities/task.js';
import type { User } from '../../src/domain/entities/user.js';
import type { OutboxWriter } from '../../src/domain/repositories/outbox-repository.js';
import type { Page, TaskFilters, TaskRepository } from '../../src/domain/repositories/task-repository.js';
import type { UserRepository } from '../../src/domain/repositories/user-repository.js';
import { ConflictError } from '../../src/shared/errors/app-error.js';

export class InMemoryUserRepository implements UserRepository {
  readonly users: User[] = [];

  async findById(id: string) {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async findByEmail(email: string) {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async create(user: User) {
    if (await this.findByEmail(user.email)) throw new ConflictError('Ya existe una cuenta con ese correo');
    this.users.push(user);
  }
}

export class InMemoryTaskRepository implements TaskRepository {
  readonly tasks = new Map<string, Task>();

  async create(task: Task) {
    this.tasks.set(task.id, task);
  }

  async findByIdForUser(id: string, userId: string) {
    const task = this.tasks.get(id);
    return task?.userId === userId ? task : null;
  }

  async listForUser(userId: string, filters: TaskFilters, { page, pageSize }: Page) {
    const matches = [...this.tasks.values()].filter((task) => {
      const props = task.toProps();
      return (
        props.userId === userId &&
        (!filters.status || props.status === filters.status) &&
        (!filters.priority || props.priority === filters.priority)
      );
    });
    return { tasks: matches.slice((page - 1) * pageSize, page * pageSize), total: matches.length };
  }

  async saveDetails(task: Task) {
    if (!(await this.findByIdForUser(task.id, task.userId))) return null;
    this.tasks.set(task.id, task);
    return task;
  }

  async saveStatus(task: Task, expectedStatus: TaskStatus) {
    const stored = await this.findByIdForUser(task.id, task.userId);
    if (stored?.status !== expectedStatus) return false;
    this.tasks.set(task.id, task);
    return true;
  }

  async deleteForUser(id: string, userId: string) {
    return (await this.findByIdForUser(id, userId)) !== null && this.tasks.delete(id);
  }
}

export class InMemoryOutbox implements OutboxWriter {
  readonly events: OutboxEvent[] = [];
  failure: Error | undefined;

  async add(event: OutboxEvent) {
    if (this.failure) throw this.failure;
    this.events.push(event);
  }
}

/** Reproduce la atomicidad: si el trabajo falla, las tareas vuelven a su estado anterior. */
export class InMemoryUnitOfWork implements UnitOfWork {
  constructor(
    private readonly tasks: InMemoryTaskRepository,
    private readonly outbox: InMemoryOutbox,
  ) {}

  async run<T>(work: (repositories: TransactionalRepositories) => Promise<T>): Promise<T> {
    const snapshot = [...this.tasks.tasks];
    try {
      return await work({ tasks: this.tasks, outbox: this.outbox });
    } catch (error) {
      this.tasks.tasks.clear();
      for (const [id, task] of snapshot) this.tasks.tasks.set(id, task);
      throw error;
    }
  }
}

export class RecordingNotifier implements EventNotifier {
  readonly notified: OutboxEvent[] = [];

  notify(event: OutboxEvent) {
    this.notified.push(event);
  }
}

export const fakePasswordHasher: PasswordHasher = {
  hash: async (password) => `hashed:${password}`,
  verify: async (password, hash) => hash === `hashed:${password}`,
};

export const fakeTokenIssuer: TokenIssuer = { issue: (userId) => `token:${userId}` };
