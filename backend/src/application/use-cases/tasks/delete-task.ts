import type { TaskRepository } from '../../../domain/repositories/task-repository.js';
import { NotFoundError } from '../../../shared/errors/app-error.js';

export class DeleteTask {
  constructor(private readonly tasks: TaskRepository) {}

  async execute(id: string, userId: string): Promise<void> {
    const deleted = await this.tasks.deleteForUser(id, userId);
    if (!deleted) throw new NotFoundError('La tarea no existe');
  }
}
