import type { Task } from '../../../domain/entities/task.js';
import type { Page, TaskFilters, TaskRepository } from '../../../domain/repositories/task-repository.js';

export class ListTasks {
  constructor(private readonly tasks: TaskRepository) {}

  execute(userId: string, filters: TaskFilters, page: Page): Promise<{ tasks: Task[]; total: number }> {
    return this.tasks.listForUser(userId, filters, page);
  }
}
