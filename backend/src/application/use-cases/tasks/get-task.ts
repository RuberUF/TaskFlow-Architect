import type { Task } from '../../../domain/entities/task.js';
import type { TaskRepository } from '../../../domain/repositories/task-repository.js';
import { NotFoundError } from '../../../shared/errors/app-error.js';

export class GetTask {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(id: string, userId: string): Promise<Task> {
    const task = await this.tasks.findByIdForUser(id, userId);
    if (!task) throw new NotFoundError('La tarea no existe');
    return task;
  }
}
